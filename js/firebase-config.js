// Firebase web config for cloud sync.
//
// This is NOT a secret. Firebase web configs are meant to be public: they only
// say WHICH Firebase project to talk to. What protects your data is
// firestore.rules (only you can read/write your progress).
//
// Leave as null to run without cloud sync (guest mode, progress stays in this browser).
// To set up: copy the `firebaseConfig` object from Firebase console →
// Project settings → Your apps → Web app, and paste it below.
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyCQoKEmE6l97eBxMQce4pNeNe9qIaU6SBM",
  authDomain: "sona-tokipona.firebaseapp.com",
  projectId: "sona-tokipona",
  storageBucket: "sona-tokipona.firebasestorage.app",
  messagingSenderId: "30408571479",
  appId: "1:30408571479:web:ea3077f862c999c87f8112",
};
