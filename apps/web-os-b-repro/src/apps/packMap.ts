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
  // money (currency is dynamic but ships in this pack as well)
  expense: "money", loan: "money", compound: "money", taxcalc: "money",
  splitbill: "money", discount: "money", savings: "money",
  // time
  worldclock: "time", countdown: "time", agecalc: "time", datecalc: "time",
  tzconvert: "time", multitimer: "time", chessclock: "time",
  // calc
  scicalc: "calc", baseconv: "calc", roman: "calc", fraction: "calc",
  equation: "calc", primes: "calc", gcdlcm: "calc", ratio: "calc", percent: "calc",
  // text
  diff: "text", wordfreq: "text", regex: "text", urlcodec: "text",
  htmlentity: "text", csvjson: "text", zenkaku: "text", kana: "text",
  morse: "text", dummytext: "text",
  // dev
  hash: "dev", uuid: "dev", pwcheck: "dev", htmlpreview: "dev",
  gradient: "dev", asciiart: "dev", barcode: "dev",
  // health
  tdee: "health", bodyfat: "health", pace: "health", weightlog: "health",
  bplog: "health", waterlog: "health", sleepcalc: "health", breathing: "health",
  // life
  habit: "life", booklog: "life", duedate: "life", petage: "life",
  wareki: "life", cooking: "life", shoesize: "life", fuel: "life",
  // learn
  flashcards: "learn", mathdrill: "learn", kanjiquiz: "learn", englishquiz: "learn",
  prefquiz: "learn", capitalquiz: "learn", periodictable: "learn", typingtest: "learn",
  // music (pack file is packs/music.tsx; "music" is also an app id —
  // the values here are pack names, the keys are app ids)
  metronome: "music", piano: "music", drumpad: "music", tuner: "music",
  pitchtraining: "music", ambient: "music",
  // image
  imgfilter: "image", imgresize: "image", imgconvert: "image", pixelart: "image",
  imgcolorpick: "image", collage: "image",
  // games1
  simon: "games1", lightsout: "games1", mastermind: "games1", hangman: "games1",
  wordle: "games1", sudoku: "games1", nonogram: "games1", hanoi: "games1",
  // games2
  gomoku: "games2", connect4: "games2", flappy: "games2", pong: "games2",
  mole: "games2", slots: "games2", blackjack: "games2", highlow: "games2",
  // games3
  slidepuzzle: "games3", flood: "games3", pegsolitaire: "games3", colormatch: "games3",
  reaction: "games3", aim: "games3", stacker: "games3", oddone: "games3",
  nummemory: "games3",
  // games4
  gridmemory: "games4", tictactoe: "games4", dotsboxes: "games4", war: "games4",
  baccarat: "games4", roulette: "games4", yacht: "games4", shooter: "games4",
  stroop: "games4",
  // fun
  omikuji: "fun", bingo: "fun", teamsplit: "fun", scoreboard: "fun",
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
  sokoban: "daily1", shoppinglist: "daily1", intervaltimer: "daily1", cipher: "daily1",
};
