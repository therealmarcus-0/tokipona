// The course: units → lessons. Hand-written. Edit freely, then run
//   node tools/validate-course.mjs
// to check every word exists, every pu word is taught once, and example
// sentences only use words taught so far.
//
// Unit order follows the chapters of the official book (pu), but all notes and
// sentences here are original. Each lesson:
//   words:     new words introduced (become flashcards in your review deck)
//   notes:     grammar explanation, shown before the exercises (simple HTML)
//   sentences: { tp: toki pona, en: English } — used for translation exercises.
//              alt: other correct toki pona versions (optional).
//
// Capitalised words in sentences (Ana, Kanata) are names and are allowed anywhere.

window.COURSE = {
  units: [
    {
      id: "u1",
      title: "First sentences",
      book: "pu chapters 1–3",
      lessons: [
        {
          id: "u1l1",
          title: "Sounds & li",
          words: ["jan", "ijo", "ni", "li"],
          notes: [
            "<b>Pronunciation.</b> toki pona has 14 letters: the vowels <b>a e i o u</b> (said like in Spanish: <i>ah, eh, ee, oh, oo</i>) and <b>j k l m n p s t w</b>. <b>j</b> sounds like English <i>y</i>. Stress always goes on the <b>first syllable</b>: <i>JA-n</i>, <i>I-jo</i>.",
            "Words never change form. <b>jan</b> means person or people; there's no plural ending and no “a” or “the”.",
            "<b>li</b> separates the subject (what you're talking about) from what you say about it:<br><code>ni li jan.</code> — This is a person.<br><code>jan li ijo.</code> — People are things.",
          ],
          sentences: [
            { tp: "ni li jan", en: "This is a person." },
            { tp: "jan li ijo", en: "People are things." },
            { tp: "ni li ijo", en: "This is a thing." },
          ],
        },
        {
          id: "u1l2",
          title: "Things & animals",
          words: ["meli", "kili", "lipu", "soweli"],
          notes: [
            "toki pona has only ~120 core words, so each one covers a whole <i>idea</i>. <b>lipu</b> is any flat thing with writing: a book, a page, a website, a card. <b>soweli</b> is any land mammal: cat, dog, bear.",
            "Same pattern as before — <b>X li Y</b>:<br><code>ni li kili.</code> — This is fruit.<br><code>meli li jan.</code> — Women are people.",
          ],
          sentences: [
            { tp: "ni li kili", en: "This is fruit." },
            { tp: "meli li jan", en: "Women are people." },
            { tp: "soweli li ijo", en: "Animals are things." },
            { tp: "ni li lipu", en: "This is a book." },
            { tp: "jan li meli", en: "The person is a woman." },
          ],
        },
        {
          id: "u1l3",
          title: "Describing words",
          words: ["pona", "suli", "lili", "telo", "tomo"],
          notes: [
            "Describing words go <b>after</b> the thing they describe: <code>soweli lili</code> = small animal (literally “animal small”).",
            "A describing word can also be the whole second half of a sentence: <code>tomo li suli.</code> — The house is big.",
            "Stack words to make new ideas: <code>tomo telo</code> (water room) = bathroom. The <b>first word is always the main thing</b>; each word after it narrows it down.",
          ],
          sentences: [
            { tp: "jan li pona", en: "The person is good." },
            { tp: "tomo li suli", en: "The house is big." },
            { tp: "soweli lili li pona", en: "The small animal is good." },
            { tp: "telo li pona", en: "Water is good." },
            { tp: "ni li tomo telo", en: "This is a bathroom." },
            { tp: "kili suli li pona", en: "Big fruit is good." },
          ],
        },
      ],
    },
    {
      id: "u2",
      title: "You and I",
      book: "pu chapter 4",
      lessons: [
        {
          id: "u2l1",
          title: "mi & sina",
          words: ["mi", "sina", "mije"],
          notes: [
            "<b>mi</b> = I, me, we. <b>sina</b> = you.",
            "Special rule: when the subject is <b>just</b> mi or <b>just</b> sina, drop the <b>li</b>:<br><code>mi pona.</code> — I am good.<br><code>sina suli.</code> — You are big.",
            "After a noun, mi/sina mean “my/your”: <code>tomo mi</code> = my house.",
          ],
          sentences: [
            { tp: "mi pona", en: "I am good." },
            { tp: "sina suli", en: "You are big." },
            { tp: "mije li jan", en: "Men are people." },
            { tp: "mi mije", en: "I am a man." },
            { tp: "tomo mi li lili", en: "My house is small." },
          ],
        },
        {
          id: "u2l2",
          title: "Groups & strength",
          words: ["kulupu", "sin", "wawa"],
          notes: [
            "<code>kulupu mi</code> = my group / my community. Remember: describers come after, and possessors (mi, sina) are describers too.",
            "Order with several describers: <code>lipu sin mi</code> = my new book (book → new → mine).",
          ],
          sentences: [
            { tp: "kulupu mi li suli", en: "My community is big." },
            { tp: "sina wawa", en: "You are strong." },
            { tp: "lipu sin li pona", en: "The new book is good." },
            { tp: "tomo lipu li sin", en: "The library is new." },
            { tp: "mije mi li wawa", en: "My husband is strong." },
          ],
        },
      ],
    },
    {
      id: "u3",
      title: "Verbs",
      book: "pu chapter 5",
      lessons: [
        {
          id: "u3l1",
          title: "Doing things with e",
          words: ["e", "jo", "moku"],
          notes: [
            "Any content word can be a verb. Put the thing receiving the action after <b>e</b>:<br><code>mi moku e kili.</code> — I eat fruit.<br><code>jan li jo e lipu.</code> — The person has a book.",
            "There's no tense. <code>mi moku</code> can mean I eat, I ate or I will eat — context tells you which.",
          ],
          sentences: [
            { tp: "mi moku e kili", en: "I eat fruit." },
            { tp: "sina jo e lipu", en: "You have a book." },
            { tp: "jan li moku e kili", en: "The person eats fruit." },
            { tp: "soweli li moku", en: "The animal is eating." },
            { tp: "mi jo e tomo suli", en: "I have a big house." },
          ],
        },
        {
          id: "u3l2",
          title: "Talk, work, know",
          words: ["kute", "pali", "sona", "toki"],
          notes: [
            "<b>toki</b> = talk, language, and also “hi!”. <b>toki pona</b> literally means “good language” or “simple talk”.",
            "<b>pali</b> = to do, to make, to work. <code>kulupu li pali e tomo.</code> — The community builds a house.",
          ],
          sentences: [
            { tp: "mi kute e sina", en: "I listen to you." },
            { tp: "kulupu li pali e tomo", en: "The community builds a house." },
            { tp: "mi sona e ni", en: "I know this." },
            { tp: "jan li toki", en: "The person is talking." },
            { tp: "toki pona li pona", en: "Toki Pona is good." },
          ],
        },
      ],
    },
    {
      id: "u4",
      title: "More describing",
      book: "pu chapter 6",
      lessons: [
        {
          id: "u4l1",
          title: "Not, bad, many",
          words: ["ala", "ike", "mute"],
          notes: [
            "<b>ala</b> means not/none and goes <b>after</b> the word it cancels:<br><code>mi moku ala.</code> — I don't eat.<br><code>mi sona ala e ni.</code> — I don't know this.",
            "<b>mute</b> after a noun = many: <code>jan mute</code> = many people.",
          ],
          sentences: [
            { tp: "mi moku ala", en: "I don't eat." },
            { tp: "kili ni li ike", en: "This fruit is bad." },
            { tp: "jan mute li pali", en: "Many people work." },
            { tp: "mi sona ala e ni", en: "I don't know this." },
            { tp: "soweli mute li ike ala", en: "Many animals are not bad." },
          ],
        },
        {
          id: "u4l2",
          title: "Above, one, parent",
          words: ["sewi", "wan", "mama", "pu"],
          notes: [
            "<b>sewi</b> = above, sky, and also sacred/divine. <b>wan</b> = one, and also united.",
            "<b>pu</b> means interacting with the official toki pona book. Fans call the book itself “pu”.",
          ],
          sentences: [
            { tp: "mama mi li pona", en: "My parent is good." },
            { tp: "kulupu li wan", en: "The community is united." },
            { tp: "lipu sewi li suli", en: "The sacred book is important." },
            { tp: "mi jo e lipu pu", en: "I have the official book." },
            { tp: "wan li pona", en: "Unity is good." },
          ],
        },
      ],
    },
    {
      id: "u5",
      title: "Questions",
      book: "pu chapter 7",
      lessons: [
        {
          id: "u5l1",
          title: "They, tools, creatures",
          words: ["ona", "ilo", "kala", "akesi"],
          notes: [
            "<b>ona</b> = he, she, it, they. Unlike mi/sina, ona <b>does</b> take li: <code>ona li moku.</code>",
            "<b>kala</b> = fish or any sea creature. <b>akesi</b> = reptile or amphibian (lizard, frog).",
          ],
          sentences: [
            { tp: "ona li moku e kala", en: "She eats fish." },
            { tp: "ilo ni li pona", en: "This tool is good." },
            { tp: "akesi li lili", en: "The lizard is small." },
            { tp: "ona li jo e ilo", en: "He has a tool." },
          ],
        },
        {
          id: "u5l2",
          title: "Asking questions",
          words: ["seme", "anu"],
          notes: [
            "<b>Yes/no questions:</b> repeat the verb with ala in the middle: <code>sina moku ala moku?</code> — Are you eating? Answer <code>moku</code> (yes) or <code>moku ala</code> (no).",
            "<b>Other questions:</b> put <b>seme</b> where the answer would go: <code>ni li seme?</code> — What is this? <code>seme li moku?</code> — Who/what is eating?",
            "<b>anu</b> = or: <code>ona li jan anu soweli?</code>",
          ],
          sentences: [
            { tp: "sina moku ala moku", en: "Are you eating?" },
            { tp: "ni li seme", en: "What is this?" },
            { tp: "seme li moku e kili", en: "Who is eating the fruit?" },
            { tp: "ona li jan anu soweli", en: "Is it a person or an animal?" },
            { tp: "sina pona ala pona", en: "Are you okay?" },
          ],
        },
      ],
    },
    {
      id: "u6",
      title: "Prepositions",
      book: "pu chapter 8",
      lessons: [
        {
          id: "u6l1",
          title: "Where: lon, tawa, tan",
          words: ["lon", "tawa", "tan"],
          notes: [
            "<b>lon</b> = at/in/on, and to exist. <b>tawa</b> = to/towards, and to move. <b>tan</b> = from, because of.",
            "They come at the end, after the verb part: <code>mi pali lon tomo.</code> — I work at home.",
            "They can be the verb too — no li-e needed after them: <code>mi lon tomo.</code> — I'm in the house. <code>ona li tawa tomo.</code> — She goes to the house.",
          ],
          sentences: [
            { tp: "mi lon tomo", en: "I am at home." },
            { tp: "ona li tawa tomo", en: "She goes to the house." },
            { tp: "kala li tan telo", en: "The fish is from the water." },
            { tp: "mi pali tawa sina", en: "I work for you." },
            { tp: "mi pali lon tomo", en: "I work at home." },
          ],
        },
        {
          id: "u6l2",
          title: "Using & giving",
          words: ["kepeken", "pana"],
          notes: [
            "<b>kepeken</b> = using, with (a tool): <code>mi moku kepeken ilo.</code>",
            "<b>pana</b> = to give, send, release. Who gets it goes after tawa: <code>ona li pana e kili tawa mi.</code>",
          ],
          sentences: [
            { tp: "mi moku kepeken ilo", en: "I eat using a tool." },
            { tp: "ona li pana e kili tawa mi", en: "She gives fruit to me." },
            { tp: "mi pana e lipu tawa mama", en: "I give the book to my parent." },
            { tp: "sina pali kepeken ilo seme", en: "What tool are you working with?" },
          ],
        },
      ],
    },
    {
      id: "u7",
      title: "Names & places",
      book: "pu chapter 9",
      lessons: [
        {
          id: "u7l1",
          title: "Names",
          words: ["nimi", "ma"],
          notes: [
            "Names are <b>describers</b> attached to a normal word, and start with a capital: <code>jan Ana</code> (a person called Ana), <code>ma Kanata</code> (Canada), <code>toki Inli</code> (English).",
            "Names are adapted to toki pona sounds: Marcus → <i>jan Mako</i>, Anthony → <i>jan Anto</i>. Pick your own toki pona name!",
          ],
          sentences: [
            { tp: "nimi mi li jan Ana", en: "My name is Ana." },
            { tp: "mi tan ma Kanata", en: "I am from Canada." },
            { tp: "nimi sina li seme", en: "What is your name?" },
            { tp: "mi toki Inli", en: "I speak English." },
            { tp: "ma ni li suli", en: "This country is big." },
          ],
        },
        {
          id: "u7l2",
          title: "Roads & hills",
          words: ["nasin", "nena", "utala"],
          notes: [
            "<b>nasin</b> = road, path, and also way/method. <b>nena</b> = bump, hill, nose, button. <b>utala</b> = fight, battle, challenge.",
          ],
          sentences: [
            { tp: "nasin ni li tawa nena", en: "This road goes to the hill." },
            { tp: "kulupu li utala", en: "The group is fighting." },
            { tp: "utala li ike", en: "Fighting is bad." },
            { tp: "mi sona e nasin", en: "I know the way." },
          ],
        },
      ],
    },
    {
      id: "u8",
      title: "Greetings & feelings",
      book: "pu chapter 10",
      lessons: [
        {
          id: "u8l1",
          title: "Commands & calling out",
          words: ["o", "a", "mu"],
          notes: [
            "<b>o</b> makes a command: <code>o moku!</code> — Eat! It replaces li (or goes before the verb): <code>sina o kute.</code> — You should listen.",
            "Put <b>o</b> after a name to call someone: <code>jan Ana o, toki!</code> — Ana, hello!",
            "<b>a</b> adds emotion (ah! oh!). <b>mu</b> is any animal noise.",
          ],
          sentences: [
            { tp: "o moku", en: "Eat!" },
            { tp: "o kute e mi", en: "Listen to me!" },
            { tp: "soweli li mu", en: "The animal makes a noise." },
            { tp: "a sina wawa", en: "Ah, you are strong!" },
            { tp: "jan Ana o toki", en: "Hello, Ana!" },
          ],
        },
        {
          id: "u8l2",
          title: "Feelings",
          words: ["pilin", "musi", "nasa", "moli"],
          notes: [
            "<b>pilin</b> = feeling, heart, to feel. <code>mi pilin pona.</code> — I feel good. <code>sina pilin seme?</code> — How do you feel?",
            "<b>musi</b> = fun, art, game. <b>nasa</b> = weird, silly, crazy. <b>moli</b> = dead, death.",
          ],
          sentences: [
            { tp: "mi pilin pona", en: "I feel good." },
            { tp: "musi li pona", en: "Games are good." },
            { tp: "jan ni li nasa", en: "This person is weird." },
            { tp: "kala li moli", en: "The fish is dead." },
            { tp: "sina pilin seme", en: "How do you feel?" },
          ],
        },
      ],
    },
    {
      id: "u9",
      title: "pi",
      book: "pu chapter 11",
      lessons: [
        {
          id: "u9l1",
          title: "Grouping with pi",
          words: ["pi", "tenpo", "awen"],
          notes: [
            "Normally every describer applies to the <b>first</b> word: <code>tomo jan pona</code> = a house that is “person” and “good” (both words describe tomo).",
            "<b>pi</b> groups the next words into one describer: <code>tomo pi jan pona</code> = house of a good person = <b>a friend's house</b>.",
            "Only use pi before <b>two or more</b> words. <code>tomo pi mi</code> is wrong — just say <code>tomo mi</code>.",
          ],
          sentences: [
            { tp: "tomo pi jan pona li suli", en: "The friend's house is big." },
            { tp: "mi awen lon tomo", en: "I stay at home." },
            { tp: "tenpo ni li pona", en: "This time is good." },
            { tp: "lipu pi kulupu mi li sin", en: "My group's book is new." },
          ],
        },
        {
          id: "u9l2",
          title: "Nature & body",
          words: ["kasi", "sijelo", "suno", "mun", "kon"],
          notes: [
            "<b>suno</b> = sun, light. <b>mun</b> = moon, star. <b>kon</b> = air, spirit. <b>kasi</b> = plant. <b>sijelo</b> = body.",
            "Practice pi: <code>sijelo pi jan wawa</code> = a strong person's body.",
          ],
          sentences: [
            { tp: "suno li suli", en: "The sun is big." },
            { tp: "kasi li moku e telo", en: "Plants drink water." },
            { tp: "sijelo mi li wawa", en: "My body is strong." },
            { tp: "mun li lon sewi", en: "The moon is in the sky." },
            { tp: "kon li pona", en: "The air is good." },
          ],
        },
      ],
    },
    {
      id: "u10",
      title: "Numbers & trade",
      book: "pu chapter 12",
      lessons: [
        {
          id: "u10l1",
          title: "Counting",
          words: ["tu", "luka", "ale", "ali"],
          notes: [
            "Numbers: <b>wan</b> 1, <b>tu</b> 2, <b>luka</b> 5 (it also means hand), <b>mute</b> 20 or many, <b>ale/ali</b> 100 or everything. (ale and ali are the same word.)",
            "Add them up: <code>tu wan</code> = 3, <code>luka tu</code> = 7, <code>luka luka</code> = 10.",
            "Numbers go after the noun: <code>kili tu</code> = two fruits.",
          ],
          sentences: [
            { tp: "mi jo e kili tu", en: "I have two fruits." },
            { tp: "ale li pona", en: "Everything is good." },
            { tp: "jan tu wan li toki", en: "Three people are talking." },
            { tp: "soweli luka li lon", en: "Five animals are here." },
          ],
        },
        {
          id: "u10l2",
          title: "Ordinals & money",
          words: ["nanpa", "mani", "esun"],
          notes: [
            "<b>nanpa</b> + number = “number X” or “Xth”: <code>jan nanpa wan</code> = the first person.",
            "<b>esun</b> = shop, market, trade. <b>mani</b> = money, wealth.",
          ],
          sentences: [
            { tp: "ni li jan nanpa wan", en: "This is the first person." },
            { tp: "mi tawa esun", en: "I go to the market." },
            { tp: "mi jo ala e mani", en: "I have no money." },
            { tp: "esun li jo e kili mute", en: "The shop has a lot of fruit." },
          ],
        },
      ],
    },
    {
      id: "u11",
      title: "Pre-verbs",
      book: "pu chapter 13",
      lessons: [
        {
          id: "u11l1",
          title: "want, can, come, try",
          words: ["wile", "ken", "kama", "lukin"],
          notes: [
            "Pre-verbs go before another verb: <code>mi wile moku.</code> — I want to eat. <code>sina ken toki.</code> — You can speak.",
            "<b>kama</b> + verb = to become / start to: <code>ona li kama pona.</code> — She is getting better. Alone, kama = to come.",
            "<b>lukin</b> = to see/look; as a pre-verb, to try: <code>mi lukin pali.</code> — I try to work. <b>sona</b> as pre-verb = know how to: <code>mi sona toki.</code>",
          ],
          sentences: [
            { tp: "mi wile moku", en: "I want to eat." },
            { tp: "sina ken toki", en: "You can speak." },
            { tp: "ona li kama pona", en: "She is getting better." },
            { tp: "mi lukin e sina", en: "I see you." },
            { tp: "mi sona toki pona", en: "I know how to speak Toki Pona." },
            { tp: "jan li kama", en: "The person comes." },
          ],
        },
      ],
    },
    {
      id: "u12",
      title: "Colours & la",
      book: "pu chapter 14",
      lessons: [
        {
          id: "u12l1",
          title: "Colours",
          words: ["kule", "jelo", "laso", "loje"],
          notes: [
            "<b>kule</b> = colour. <b>jelo</b> yellow, <b>laso</b> blue <i>or green</i>, <b>loje</b> red.",
            "Mix them: <code>loje jelo</code> = orange, <code>laso jelo</code> = yellow-green.",
          ],
          sentences: [
            { tp: "kili li jelo", en: "The fruit is yellow." },
            { tp: "kule ni li pona", en: "This colour is nice." },
            { tp: "telo li laso", en: "The water is blue." },
            { tp: "kasi li laso", en: "The plant is green." },
          ],
        },
        {
          id: "u12l2",
          title: "Context with la",
          words: ["pimeja", "walo", "la"],
          notes: [
            "<b>la</b> sets up context: [context] <b>la</b> [main sentence].<br><code>tenpo suno la mi pali.</code> — During the day, I work.",
            "The context can be a whole sentence, giving “if/when”: <code>sina pilin ike la mi pilin ike.</code> — If you feel bad, I feel bad.",
          ],
          sentences: [
            { tp: "tenpo suno la mi pali", en: "During the day, I work." },
            { tp: "soweli li walo", en: "The animal is white." },
            { tp: "tenpo pimeja la mun li lon", en: "At night, the moon is out." },
            { tp: "sina pilin ike la mi pilin ike", en: "If you feel bad, I feel bad." },
          ],
        },
      ],
    },
    {
      id: "u13",
      title: "Position words",
      book: "pu chapter 15",
      lessons: [
        {
          id: "u13l1",
          title: "Inside, behind, front",
          words: ["insa", "monsi", "sinpin"],
          notes: [
            "Position words are nouns used with lon: <code>lon insa tomo</code> = in the inside of the house = inside the house.",
            "<b>monsi</b> = back, behind. <b>sinpin</b> = front, face, wall.",
          ],
          sentences: [
            { tp: "mi lon insa tomo", en: "I am inside the house." },
            { tp: "soweli li lon monsi mi", en: "The animal is behind me." },
            { tp: "sinpin ona li pona", en: "Her face is nice." },
          ],
        },
        {
          id: "u13l2",
          title: "Legs, side, below",
          words: ["noka", "poka", "anpa"],
          notes: [
            "<b>noka</b> = leg, foot, bottom part. <b>poka</b> = side, hip, nearby: <code>lon poka mi</code> = next to me. <b>anpa</b> = below, down, humble.",
          ],
          sentences: [
            { tp: "noka mi li wawa", en: "My legs are strong." },
            { tp: "jan pona li lon poka mi", en: "My friend is beside me." },
            { tp: "kala li lon anpa telo", en: "The fish is under the water." },
            { tp: "mi tawa anpa", en: "I go down." },
          ],
        },
      ],
    },
    {
      id: "u14",
      title: "Particles & more",
      book: "pu chapter 16",
      lessons: [
        {
          id: "u14l1",
          title: "and, but, only, same",
          words: ["en", "taso", "ante", "sama"],
          notes: [
            "<b>en</b> joins subjects: <code>mi en sina li pona.</code> — You and I are good. (Notice li comes back: the subject isn't just mi anymore.)",
            "<b>taso</b> at the start = but; after a word = only: <code>mi taso</code> = only me.",
            "<b>sama</b> = same, like. <b>ante</b> = different, other, change.",
          ],
          sentences: [
            { tp: "mi en sina li pona", en: "You and I are good." },
            { tp: "taso mi wile moku", en: "But I want to eat." },
            { tp: "ona li sama mi", en: "He is like me." },
            { tp: "tomo ni li ante", en: "This house is different." },
          ],
        },
        {
          id: "u14l2",
          title: "Cold, sweet, open",
          words: ["lete", "suwi", "lupa", "open"],
          notes: [
            "<b>lete</b> = cold, raw. <b>suwi</b> = sweet, cute. <b>lupa</b> = hole, door, window. <b>open</b> = to open, to start.",
          ],
          sentences: [
            { tp: "telo li lete", en: "The water is cold." },
            { tp: "kili li suwi", en: "The fruit is sweet." },
            { tp: "o open e lupa", en: "Open the door!" },
            { tp: "soweli lili li suwi", en: "The little animal is cute." },
          ],
        },
      ],
    },
    {
      id: "u15",
      title: "Hunting adventure",
      book: "pu chapter 17",
      lessons: [
        {
          id: "u15l1",
          title: "Hunting",
          words: ["alasa", "waso", "pipi", "weka"],
          notes: [
            "<b>alasa</b> = hunt, search; as a pre-verb, try. <b>waso</b> = bird. <b>pipi</b> = bug. <b>weka</b> = away, absent; <code>weka e</code> = remove.",
          ],
          sentences: [
            { tp: "mi alasa e soweli", en: "I hunt animals." },
            { tp: "waso li tawa sewi", en: "The bird goes up." },
            { tp: "pipi li lili", en: "Bugs are small." },
            { tp: "o weka e pipi", en: "Remove the bug!" },
          ],
        },
        {
          id: "u15l2",
          title: "Head, cloth, stick",
          words: ["lawa", "len", "linja", "palisa", "pakala"],
          notes: [
            "<b>lawa</b> = head, to lead; <code>jan lawa</code> = leader. <b>len</b> = cloth, clothes. <b>linja</b> = string, hair. <b>palisa</b> = stick. <b>pakala</b> = broken, to break (also a mild swear word).",
          ],
          sentences: [
            { tp: "lawa mi li pilin ike", en: "My head hurts." },
            { tp: "len sina li pona", en: "Your clothes are nice." },
            { tp: "mi pakala e palisa", en: "I broke the stick." },
            { tp: "jan lawa li toki", en: "The leader speaks." },
            { tp: "linja ona li laso", en: "Her hair is blue." },
          ],
        },
      ],
    },
    {
      id: "u16",
      title: "Cooking adventure",
      book: "pu chapter 18",
      lessons: [
        {
          id: "u16l1",
          title: "In the kitchen",
          words: ["pan", "seli", "uta", "supa"],
          notes: [
            "<b>pan</b> = grain, bread, rice. <b>seli</b> = fire, heat, to cook. <b>uta</b> = mouth. <b>supa</b> = table, flat surface.",
            "Cooking is just heating: <code>mi seli e pan.</code> — I cook the bread.",
          ],
          sentences: [
            { tp: "mi moku e pan", en: "I eat bread." },
            { tp: "seli li suli", en: "The fire is big." },
            { tp: "pan li lon supa", en: "The bread is on the table." },
            { tp: "mi seli e pan", en: "I cook the bread." },
          ],
        },
        {
          id: "u16l2",
          title: "Love, sleep, finish",
          words: ["lape", "olin", "pini"],
          notes: [
            "<b>olin</b> = love. <b>lape</b> = sleep, rest. <b>pini</b> = finished, past, end.",
            "Past tense when you need it: <code>tenpo pini la</code> = in the past.",
          ],
          sentences: [
            { tp: "mi wile lape", en: "I want to sleep." },
            { tp: "mi olin e sina", en: "I love you." },
            { tp: "mi pini e pali", en: "I finished the work." },
            { tp: "tenpo pini la mi lape", en: "In the past, I slept." },
          ],
        },
        {
          id: "u16l3",
          title: "Dirty, hard, containers",
          words: ["jaki", "kiwen", "ko", "poki"],
          notes: [
            "<b>jaki</b> = dirty, gross. <b>kiwen</b> = hard thing, rock, metal. <b>ko</b> = paste, powder, goo. <b>poki</b> = box, bowl, cup.",
          ],
          sentences: [
            { tp: "tomo li jaki", en: "The house is dirty." },
            { tp: "kiwen li suli", en: "The rock is big." },
            { tp: "ko li lon poki", en: "The paste is in the bowl." },
            { tp: "o pana e poki tawa mi", en: "Give me the box!" },
          ],
        },
        {
          id: "u16l4",
          title: "Shapes, skin, sound, writing",
          words: ["sike", "selo", "kalama", "sitelen"],
          notes: [
            "<b>sike</b> = circle, ball, round, year. <b>selo</b> = skin, outer layer. <b>kalama</b> = sound, to make noise; <code>kalama musi</code> = music. <b>sitelen</b> = picture, writing, to draw/write.",
            "<b>sitelen pona</b> is toki pona's own writing system — that's the next unit!",
          ],
          sentences: [
            { tp: "mun li sike", en: "The moon is round." },
            { tp: "mi sitelen e lipu", en: "I write a document." },
            { tp: "kalama musi li pona", en: "Music is good." },
            { tp: "selo kili li jelo", en: "The fruit's skin is yellow." },
          ],
        },
      ],
    },
  ],

  // Words that are in pu but deliberately not taught in lessons (still in the dictionary).
  skipped: ["unpa"],

  // sitelen pona: unlocked after the last spoken unit's test (or "peek early").
  // Required for 100% completion. Its lessons are generated from the course
  // order (glyphs for the words taught in units 1–3, 4–6, …).
  sitelen: {
    id: "sp",
    title: "sitelen pona",
    notes: [
      "<b>sitelen pona</b> (“good writing”) gives every word its own glyph. You already know the words, so now you only learn their shapes.",
      "Write left to right, top to bottom. Many glyphs are pictures of the idea: <b>suno</b> is a sun, <b>tomo</b> a house, <b>uta</b> a mouth.",
      "Names go inside a box (a <i>cartouche</i>). Each glyph in the box stands for the <b>first letter</b> of its word, so <b>Ana</b> is written with the glyphs for <b>a</b>kesi, <b>n</b>asin, <b>a</b>kesi.",
    ],
    groups: [
      ["u1", "u2", "u3"],
      ["u4", "u5", "u6"],
      ["u7", "u8", "u9"],
      ["u10", "u11", "u12"],
      ["u13", "u14"],
      ["u15", "u16"],
    ],
  },
};

// Ready-made vocab sets (any word in the dictionary, not only course words).
window.VOCAB_SETS = [
  { id: "colours", title: "Colours", words: ["kule", "jelo", "laso", "loje", "pimeja", "walo"] },
  { id: "numbers", title: "Numbers", words: ["wan", "tu", "luka", "mute", "ale", "ali", "nanpa", "ala"] },
  { id: "body", title: "Body", words: ["sijelo", "lawa", "uta", "noka", "luka", "linja", "selo", "sinpin", "monsi", "nena", "pilin", "insa"] },
  { id: "people", title: "People & family", words: ["jan", "mi", "sina", "ona", "mama", "meli", "mije", "kulupu", "nimi"] },
  { id: "animals", title: "Animals", words: ["soweli", "waso", "kala", "akesi", "pipi", "mu"] },
  { id: "nature", title: "Nature", words: ["suno", "mun", "kon", "telo", "kasi", "ma", "nena", "kiwen", "seli", "lete", "sewi", "anpa"] },
  { id: "feelings", title: "Feelings & qualities", words: ["pilin", "pona", "ike", "musi", "nasa", "olin", "suwi", "wawa", "jaki", "pakala", "moli"] },
  { id: "particles", title: "Grammar words", words: ["li", "e", "pi", "la", "o", "en", "anu", "a", "seme", "taso", "ala"] },
  { id: "prepositions", title: "Prepositions & pre-verbs", words: ["lon", "tawa", "tan", "kepeken", "sama", "wile", "ken", "kama", "lukin", "sona", "alasa", "awen", "open", "pini"] },
  { id: "food", title: "Food & home", words: ["moku", "kili", "pan", "telo", "seli", "supa", "poki", "ko", "tomo", "lupa", "len", "ilo"] },
];
