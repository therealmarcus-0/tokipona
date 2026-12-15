// Cloud sync: keeps a profile the same on every device you sign in on, and
// shows friends' stats live. (review-critical — this touches saved progress)
//
// The big idea:
//   * localStorage is still the "real" copy the app uses. The cloud is a mirror.
//   * Every change is pushed a few seconds later inside a TRANSACTION:
//       read cloud copy → merge with ours (Store.mergeProfiles) → write result.
//     Merging means two devices can never erase each other's progress.
//   * When another device changes the cloud copy, we merge it into ours.
//   * Anything from the cloud is validated first (Store.parseCloudProfile);
//     a damaged cloud copy is never merged into local progress.
//
// The cloud is reached through an "adapter" so tests can use a fake one:
//   adapter.onAuth(cb)                 cb({uid, name} | null) on sign-in/out
//   adapter.signIn() / signOut()
//   adapter.getUser(uid)               → JSON string | null
//   adapter.transactUser(uid, fn)      fn(currentJsonOrNull) → newJson | null (null = don't write)
//   adapter.listenUser(uid, cb)        cb(json | null) on remote changes; returns unsubscribe()
//   adapter.setSummary(uid, obj)
//   adapter.listenSummary(uid, cb)     cb(obj | null); returns unsubscribe()
(function (root) {
  const Store = root.Store || (typeof require !== "undefined" ? require("./storage.js") : null);

  // hooks (from app.js):
  //   getState()          → the app's state object { profiles, activeId, … }
  //   saveLocal(state)    → save to localStorage WITHOUT triggering another push
  //   onChange()          → redraw the screen after remote progress arrived
  //   onStatus(status)    → "guest" | "signed-out" | "needs-link" | "syncing" | "synced" | "offline" | "error"
  //   onFriends(map)      → { uid: summary } for live friend cards
  function makeSync(adapter, hooks, opts = {}) {
    const DEBOUNCE_MS = opts.debounceMs ?? 3000;
    const RETRY_MS = opts.retryMs ?? 30000;
    let user = null;
    let status = "signed-out";
    let lastRemoteJson = null; // what we last saw/wrote in the cloud (to skip pointless writes)
    let unsubUser = null;
    let friendUnsubs = {};
    const friends = {};
    let timer = null;
    let dirty = false;
    let busy = false;
    let errorMsg = "";

    function setStatus(s, msg = "") {
      status = s;
      errorMsg = msg;
      hooks.onStatus(s, msg);
    }

    // The local profile linked to the signed-in Google account (or null).
    function linked() {
      if (!user) return null;
      const st = hooks.getState();
      return Object.values(st.profiles).find((p) => p.cloudUid === user.uid) || null;
    }

    // Replace the linked profile in local state with `p` and save (no push).
    //
    // It updates the existing object IN PLACE instead of swapping in a new one,
    // because an open lesson or review screen is holding onto that object —
    // swapping it would make the screen save its answers into a stale copy.
    function putLocal(p) {
      const st = hooks.getState();
      const cur = st.profiles[p.id];
      if (cur && cur !== p) {
        for (const k of Object.keys(cur)) delete cur[k];
        Object.assign(cur, p);
      } else {
        st.profiles[p.id] = p;
      }
      hooks.saveLocal(st);
    }

    adapter.onAuth(async (u) => {
      stopListening();
      user = u;
      if (!u) return setStatus("signed-out");
      if (!linked()) return setStatus("needs-link");
      await start();
    });

    async function start() {
      setStatus("syncing");
      await pushNow(); // first sync: merge both ways
      const me = linked();
      if (!me) return;
      unsubUser = adapter.listenUser(user.uid, onRemote);
      watchFriends();
      ensureFriendCode().catch(() => {}); // offline? we'll try again next time
    }

    // Give this account a short 6-digit friend code (once). The code is
    // reserved in the cloud (codes/{code} → uid) so nobody else can take it,
    // then saved on the profile, which syncs it to your other devices.
    const CODE_RE = /^[0-9]{6}$/;
    let claiming = false;
    async function ensureFriendCode() {
      const me = linked();
      if (!me || me.friendCode || claiming) return;
      claiming = true;
      const uid = user.uid;
      try {
        for (let attempt = 0; attempt < 10; attempt++) {
          const code = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
          const won = await adapter.claimCode(code, uid);
          if (!user || user.uid !== uid) return; // account changed meanwhile
          if (won) {
            const now = linked();
            if (!now || now.friendCode) return; // another device got here first — keep theirs
            putLocal({ ...now, friendCode: code });
            schedulePush();
            hooks.onChange();
            return;
          }
          // that code belongs to someone else → try another one
        }
      } finally {
        claiming = false;
      }
    }

    function stopListening() {
      if (unsubUser) unsubUser();
      unsubUser = null;
      for (const u of Object.values(friendUnsubs)) u();
      friendUnsubs = {};
      for (const k of Object.keys(friends)) delete friends[k];
      lastRemoteJson = null;
      clearTimeout(timer);
    }

    const canon = (x) => Store.stableStringify(x);

    // Another device changed the cloud copy → merge it into ours.
    function onRemote(json) {
      if (json == null || json === lastRemoteJson) return;
      const me = linked();
      if (!me) return;
      let remote;
      try {
        remote = Store.parseCloudProfile(json);
      } catch (e) {
        return setStatus("error", e.message);
      }
      lastRemoteJson = json;
      const merged = Store.mergeProfiles(me, remote);
      putLocal(merged);
      hooks.onChange();
      // If we had something the cloud didn't, send it back up.
      if (canon(merged) !== json) schedulePush();
      else setStatus("synced");
    }

    // Called by the app after every local save.
    function schedulePush() {
      if (!linked()) return;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(pushNow, DEBOUNCE_MS);
    }

    async function pushNow() {
      clearTimeout(timer);
      const me = linked();
      if (!me) return;
      if (busy) {
        dirty = true; // the push in flight will start another one when it finishes
        return;
      }
      // Remember WHICH account and profile this push is for. If someone signs
      // out / another person signs in while it's in flight, we must not mix
      // their progress into this account (or the other way round).
      const uid = user.uid;
      const myId = me.id;
      const stillSameUser = () => user && user.uid === uid;
      busy = true;
      dirty = false;
      setStatus("syncing");
      let merged = null;
      try {
        const written = await adapter.transactUser(uid, (currentJson) => {
          // This function may run more than once (Firestore retries on conflicts),
          // so it must not change anything outside itself.
          if (!stillSameUser()) throw new Error("account changed");
          const local = hooks.getState().profiles[myId];
          if (!local) throw new Error("profile removed");
          if (currentJson == null) {
            merged = local;
          } else {
            const remote = Store.parseCloudProfile(currentJson); // throws if damaged → nothing written
            merged = Store.mergeProfiles(local, remote);
          }
          const json = canon(merged);
          return json === currentJson ? null : json;
        });
        if (stillSameUser()) {
          lastRemoteJson = written ?? canon(merged);
          // Merge again with what's local NOW: you may have answered a card while
          // the push was in flight, and that answer must not be overwritten.
          const now = hooks.getState().profiles[myId];
          if (now) putLocal(Store.mergeProfiles(now, merged));
          await adapter.setSummary(uid, summaryDoc(merged));
          if (stillSameUser()) setStatus("synced");
          if (written !== null) hooks.onChange();
          // No friend code yet (e.g. the first try was offline)? Try again now.
          if (stillSameUser() && !(linked() || {}).friendCode) ensureFriendCode().catch(() => {});
        }
      } catch (e) {
        if (stillSameUser()) {
          dirty = true;
          if (e instanceof Store.StoreError) setStatus("error", e.message);
          else {
            setStatus("offline", e && e.message);
            clearTimeout(timer);
            timer = setTimeout(pushNow, RETRY_MS); // try again later
          }
        }
      } finally {
        busy = false;
      }
      if (!stillSameUser()) {
        if (user && linked()) schedulePush(); // a different person signed in meanwhile → sync them now
      } else if (dirty && status === "synced") {
        schedulePush(); // changes made while we were pushing
      }
    }

    // The public stats card other people can see. Numbers, name and avatar only.
    function summaryDoc(p) {
      const s = Store.summary(p);
      return {
        name: String(s.name).slice(0, 30),
        avatar: String(s.avatar).slice(0, 8),
        xp: s.xp, streak: s.streak, longest: s.longest,
        wordsLearned: s.wordsLearned, wordsMature: s.wordsMature,
        lessonsDone: s.lessonsDone, testsPassed: s.testsPassed, accuracy: s.accuracy,
        updatedAt: Date.now(),
      };
    }

    function watchFriends() {
      const me = linked();
      if (!me) return;
      for (const code of me.friendCodes) {
        if (friendUnsubs[code] || code === user.uid) continue;
        friendUnsubs[code] = adapter.listenSummary(code, (sum) => {
          if (sum && typeof sum === "object") friends[code] = sum;
          else delete friends[code];
          hooks.onFriends({ ...friends });
        });
      }
    }

    // ---- actions the UI can call ----

    // Link a local profile to the signed-in account.
    //   profileId = an existing local profile, or null = "download my cloud profile here"
    // Never throws away local progress: whatever is already on this device is merged.
    async function link(profileId) {
      if (!user) throw new Store.StoreError("Sign in first.");
      const uid = user.uid;
      const remoteJson = await adapter.getUser(uid);
      if (!user || user.uid !== uid) throw new Store.StoreError("The account changed — try again.");
      const remote = remoteJson ? Store.parseCloudProfile(remoteJson) : null;
      const st = hooks.getState();
      let p;
      if (profileId) {
        const local = st.profiles[profileId];
        if (!local) throw new Store.StoreError("That profile doesn't exist.");
        p = { ...local, cloudUid: uid };
        if (remote && remote.id !== profileId) {
          // Use the cloud profile's id so every device agrees on it.
          delete st.profiles[profileId];
          if (st.activeId === profileId) st.activeId = remote.id;
          p = { ...p, id: remote.id };
        }
        if (remote) p = Store.mergeProfiles(p, remote);
      } else {
        if (!remote) throw new Store.StoreError("There's no cloud profile yet — pick a profile on this device instead.");
        p = { ...remote, cloudUid: uid };
      }
      // A profile with this id may already be on this device (e.g. restored from
      // an export file) — merge it in rather than replacing it.
      const existing = st.profiles[p.id];
      if (existing) {
        if (existing.cloudUid && existing.cloudUid !== uid) {
          throw new Store.StoreError("That profile is linked to a different Google account.");
        }
        p = Store.mergeProfiles({ ...existing, cloudUid: uid }, p);
      }
      putLocal(p); // in place if it already exists
      st.activeId = p.id;
      hooks.saveLocal(st);
      await start();
      return p.id;
    }

    // `code` = a 6-digit friend code ("482 913"), or an old long code.
    async function addFriend(code) {
      const me = linked();
      if (!me) throw new Store.StoreError("Sign in to add friends.");
      const typed = String(code || "").replace(/[\s-]/g, "");
      const uidAtStart = user.uid;
      if (CODE_RE.test(typed)) {
        if (typed === me.friendCode) throw new Store.StoreError("That's your own code!");
        const found = await adapter.lookupCode(typed);
        if (!user || user.uid !== uidAtStart) throw new Store.StoreError("The account changed — try again.");
        if (!found) throw new Store.StoreError("No one has that code. Check the numbers and try again.");
        code = found;
      } else if (/^[A-Za-z0-9]{10,64}$/.test(typed)) {
        code = typed; // old-style long code = the friend's account id
      } else {
        throw new Store.StoreError("Friend codes are 6 digits, like 482 913.");
      }
      if (code === user.uid) throw new Store.StoreError("That's your own code!");
      if (!me.friendCodes.includes(code)) me.friendCodes.push(code);
      me.updatedAt = Date.now();
      putLocal(me);
      watchFriends();
      schedulePush();
    }

    // Recovery: replace a damaged cloud copy with this device's progress.
    async function overwriteCloud() {
      const me = linked();
      if (!me) return;
      const uid = user.uid; // pin to this account, like pushNow does
      await adapter.transactUser(uid, () => {
        if (!user || user.uid !== uid) throw new Error("account changed");
        return canon(me);
      });
      if (!user || user.uid !== uid) return;
      lastRemoteJson = canon(me);
      setStatus("synced");
    }

    // For the "back online" browser event.
    function retry() {
      if (dirty || status === "offline") pushNow();
    }

    return {
      schedulePush, pushNow, link, addFriend, overwriteCloud, retry,
      signIn: () => adapter.signIn(),
      signOut: () => adapter.signOut(),
      user: () => user,
      status: () => status,
      error: () => errorMsg,
      friends: () => ({ ...friends }),
      linked,
      summaryDoc,
    };
  }

  // ---- adapters ----

  // Real Firebase (compat SDK loaded by <script> tags in index.html).
  function firebaseAdapter(firebase, config) {
    firebase.initializeApp(config);
    const auth = firebase.auth();
    const db = firebase.firestore();
    const userRef = (uid) => db.collection("users").doc(uid);
    const sumRef = (uid) => db.collection("summaries").doc(uid);
    return {
      onAuth: (cb) => auth.onAuthStateChanged((u) => cb(u ? { uid: u.uid, name: u.displayName || "" } : null)),
      signIn: () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()),
      signOut: () => auth.signOut(),
      getUser: async (uid) => {
        const s = await userRef(uid).get();
        return s.exists ? s.data().data : null;
      },
      transactUser: (uid, fn) =>
        db.runTransaction(async (t) => {
          const snap = await t.get(userRef(uid));
          const next = fn(snap.exists ? snap.data().data : null);
          if (next !== null) t.set(userRef(uid), { data: next, savedAt: firebase.firestore.FieldValue.serverTimestamp() });
          return next;
        }),
      listenUser: (uid, cb) =>
        userRef(uid).onSnapshot(
          (s) => {
            if (s.metadata.hasPendingWrites) return; // our own write echoing back
            cb(s.exists ? s.data().data : null);
          },
          () => {}
        ),
      setSummary: (uid, obj) => sumRef(uid).set(obj),
      listenSummary: (uid, cb) => sumRef(uid).onSnapshot((s) => cb(s.exists ? s.data() : null), () => cb(null)),
      // Reserve a friend code. Resolves true if it's now ours, false if taken.
      claimCode: (code, uid) =>
        db.runTransaction(async (t) => {
          const ref = db.collection("codes").doc(code);
          const snap = await t.get(ref);
          if (snap.exists) return snap.data().uid === uid;
          t.set(ref, { uid });
          return true;
        }),
      lookupCode: async (code) => {
        const s = await db.collection("codes").doc(code).get();
        return s.exists ? s.data().uid : null;
      },
    };
  }

  // In-memory fake cloud for tests. One FakeCloud = one "server"; call
  // cloud.device() to get an adapter for each simulated device.
  function FakeCloud() {
    const users = {}, sums = {}, codes = {};
    const userL = {}, sumL = {};
    const fire = (map, uid, val) => (map[uid] || []).forEach((cb) => cb(val));
    return {
      users, sums, codes,
      device() {
        let authCb = null, signedIn = null;
        const dev = {
          offline: false,
          onAuth: (cb) => (authCb = cb),
          signIn: async (uid = "uidMarcus1234", name = "Marcus") => {
            signedIn = { uid, name };
            await authCb(signedIn);
          },
          signOut: async () => {
            signedIn = null;
            await authCb(null);
          },
          getUser: async (uid) => {
            if (dev.offline) throw new Error("offline");
            return users[uid] ?? null;
          },
          transactUser: async (uid, fn) => {
            if (dev.offline) throw new Error("offline");
            const next = fn(users[uid] ?? null);
            if (next !== null) {
              users[uid] = next;
              setTimeout(() => fire(userL, uid, next), 0);
            }
            return next;
          },
          listenUser: (uid, cb) => {
            (userL[uid] ||= []).push(cb);
            return () => (userL[uid] = userL[uid].filter((x) => x !== cb));
          },
          setSummary: async (uid, obj) => {
            if (dev.offline) throw new Error("offline");
            sums[uid] = obj;
            fire(sumL, uid, obj);
          },
          listenSummary: (uid, cb) => {
            (sumL[uid] ||= []).push(cb);
            if (sums[uid]) cb(sums[uid]);
            return () => (sumL[uid] = sumL[uid].filter((x) => x !== cb));
          },
          claimCode: async (code, uid) => {
            if (dev.offline) throw new Error("offline");
            if (codes[code]) return codes[code] === uid;
            codes[code] = uid;
            return true;
          },
          lookupCode: async (code) => {
            if (dev.offline) throw new Error("offline");
            return codes[code] ?? null;
          },
        };
        return dev;
      },
    };
  }

  const Sync = { makeSync, firebaseAdapter, FakeCloud };
  if (typeof module !== "undefined") module.exports = Sync;
  else root.Sync = Sync;
})(typeof window !== "undefined" ? window : globalThis);
