/**
 * App → lazy pack membership (appId → pack file base name under
 * src/apps/packs/). This mirrors the NEW_APPS table in
 * components/Desktop.tsx; it exists so the build-time release plugin
 * (vite.config.ts) can attribute REAL measured chunk bytes to each
 * app for the App Store's size display (app-manifest.json `appSizes`).
 *
 * An app's measured size is the total bytes of its pack's chunk
 * closure beyond the OS shell closure — i.e. what loading that app
 * actually costs. Apps that live in several packs' shared chunks or
 * in the main bundle itself are not listed here and report size 0
 * ("OS同梱"). Dynamic apps (appVersions.ts DYNAMIC_APPS) are measured
 * from their pack too and take precedence over this table.
 *
 * Keep in sync when adding a lazy-pack app in Desktop.tsx.
 */
export const APP_PACK: Record<string, string> = {
  // 2026-12-16 consolidated hubs
  gamebox: "consol-game",
  craftcalc: "consol-calc",
  mathtools: "consol-calc",
  convbox: "consol-calc",
  learnbox: "consol-learn",
  fortunebox: "consol-fun",
  funbox: "consol-fun",
  healthbox: "consol-health",
  lifebox: "consol-life",
  moneybox: "consol-life",
  devbox: "consol-tools",
  textbox: "consol-tools",
  timebox: "consol-tools",
  musicbox: "consol-tools",
  imagebox: "consol-tools",
  // Wave 10 (2026-12-14)
  hubcalc: "wave10sys", keywallet: "wave10sys", hintseed: "wave10sys",
  // Wave 11 (2026-12-15)
  hubgame: "wave10sys", hublife: "wave10sys", hubtext: "wave10sys",
  hubdev: "wave10sys", hublearn: "wave10sys",
  docs3: "wave10a", quizlab: "wave10a", majority: "wave10a", topicwatch: "wave10a",
  deskbreak: "wave10b",     sellassist: "wave10b", namebuilder: "wave10b",       // money (currency is dynamic but ships in this pack as well)
  expense: "money", loan: "money", compound: "money", taxcalc: "money",
  splitbill: "money", discount: "money", savings: "money",
  // time
  worldclock: "time",     // calc
  scicalc: "calc",     // text
  diff: "text", regex: "text",       // dev
  hash: "dev",     // health
  tdee: "health", weightlog: "health",
  waterlog: "health", breathing: "health",
  // life
  habit: "life", booklog: "life",   wareki: "life",   // learn
  flashcards: "learn",   periodictable: "learn", typingtest: "learn",
  // music (pack file is packs/music.tsx; "music" is also an app id —
  // the values here are pack names, the keys are app ids)
  metronome: "music", piano: "music", drumpad: "music", tuner: "music",
  ambient: "music",
  // image
  imgfilter: "image", imgresize: "image", imgconvert: "image", pixelart: "image",
  collage: "image",
  // games1
    sudoku: "games1",   // games2
  gomoku: "games2",   blackjack: "games2",   // games3
        // games4
        // fun
  omikuji: "fun", scoreboard: "fun",
  voicerec: "fun", tts: "fun", emoji: "fun",
  // system2
  sysmonitor: "system2", storageinfo: "system2", deviceinfo: "system2",
  battery: "system2", network: "system2", permissions: "system2",
  sensors: "system2", avcheck: "system2",
  // system3
  clipboardhist: "system3", notifcenter: "system3", recentapps: "system3",
  quicksettings: "system3", backup: "system3", stickynotes: "system3",
  speechmemo: "system3", eyedropper: "system3",
  // osapps
  users: "osapps", wallpapers: "osapps", vault: "osapps",
  // files2
  vfiles: "files2", trash: "files2", ziptool: "files2",
  // media2
  imgview: "media2", videoplayer: "media2", audioplayer: "media2",
  pdfview: "media2", qrscan: "media2", screenrec: "media2",
  // prod
  contacts: "prod", spreadsheet: "prod",
  // daily1
  sokoban: "daily1", shoppinglist: "daily1",   // daily2
  fridge: "daily2", tournament: "daily2",   // daily3
  subsc: "daily3",   // daily4
  recipebox: "daily4",
  // daily5
    // daily6
    // daily7
  studylog: "daily7",
  // daily8
  vocab: "daily8", packlist: "daily8",
  // daily9
  kanban: "daily9", mealplan: "daily9",
  // daily10
  mindmap: "daily10",   // daily11
    // daily12
    // daily13
  moonphase: "daily13",
  // daily14
    // daily15
    // daily16
    // daily17
  poilog: "daily17", furusato: "daily17",   // daily18
    // daily19
    // daily20
    // daily21（ハブ内セクション：hydration / typingtest / savingsgoal）
  // daily22
  daycounter: "daily22", sleepcalc: "daily22", decisionwheel: "daily22",
  // daily23
  postage: "daily23", karaokelist: "daily23", mahjongscore: "daily23",
  // daily24
  dewpoint: "daily24", parkingfee: "daily24", haikucount: "daily24",
  // daily25
  otoshidama: "daily25", dofcalc: "daily25", bpmdelay: "daily25",
  // daily26
  evrange: "daily26", bakerspercent: "daily26", fukubukuro: "daily26",
  // daily27
  thawtime: "daily27", pipefreeze: "daily27", sobaamount: "daily27",
  // daily28
  mochicalc: "daily28", sunrise: "daily28", karuta: "daily28",
    // newcalc (400本化)
  salary: "newcalc",   // newlife (400本化)
  medlog: "newlife", diary: "newlife", emergency: "newlife", trashday: "newlife",
  // newfun (400本化)
  fortune: "newfun", janken: "newfun",   // newgame1 (400本化)
  tetris: "newgame1", sevens: "newgame1", chess: "newgame1", aquarium: "newgame1", fireworks: "newgame1",   // newgame2 (400本化)
  fishing: "newgame2", farming: "newgame2",   // newlearn (400本化)
    // newtool (400本化)
  decibel: "newtool", level: "newtool", compass: "newtool", ruler: "newtool",   // newhealth (400本化)
  stretch: "newhealth", workoutlog: "newhealth", sleeplog: "newhealth", calog: "newhealth",   // newmedia (400本化)
  beatmaker: "newmedia", whitegen: "newmedia", slideshow: "newmedia", photoframe: "newmedia", mirror: "newmedia", nightlight: "newmedia", flashlight: "newmedia", magnifier: "newmedia", teleprompter: "newmedia", };
