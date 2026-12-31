/**
 * Per-app versions + the dynamic (hot-swappable) app table.
 *
 * App-store update model (2026-11-26): every app carries a version.
 * Apps not listed here are version "1.0". When an app's code changes
 * meaningfully (e.g. a wrapper is replaced by a real API app), bump
 * its version here — installed users then see an update in the App
 * Store (auto-update is the default; see lib/appUpdates.ts).
 *
 * DYNAMIC_APPS lists apps whose code is delivered as a separately
 * loadable pack chunk (see lib/appUpdates.ts + the build-time
 * /app-manifest.json). Those apps can be updated INSIDE a running tab:
 * the loader resolves the pack file for the wanted version from the
 * manifest history, so no page reload is ever needed. All other apps
 * ride the (silent) OS build update and take effect on the next
 * natural reload.
 *
 * How to ship an app update:
 *   1. Change the app code.
 *   2. Bump its version below.
 *   3. Add a What's New note in apps/whatsnew.ts.
 *   4. Deploy both editions as usual (deploy-both.sh).
 */

export const DEFAULT_APP_VERSION = "1.0";

export const APP_VERSIONS: Record<string, string> = {
  // 2026-12-16 絵文字→同梱グリフ置き換えで中身が変わったアプリ
  maps: "1.1",
  // 2026-12-14 自己改善ループ（サイクル4）で daily1〜daily10 の各アプリを大幅改善したため一括で +0.1
  // 1.1 (2026-12-04, daily-packs) WebUI-kit redesign
  recipebox: "1.2",
  // Chromebookモード（2026-12-02）: 新規2本はいずれも 1.0。
  keyboardshortcuts: "1.2", // 1.2 (2026-12-18, B-4): カスタム割り当て（設定で追加したホットキー）を先頭のグループに表示。
  explore: "1.1",
  // 2026-12-02 日次追加の3本（departures／envelopes／recipebox）は未記載のため 1.0 として扱う。
  // 2026-12-03 日次追加の subnetcalc も未記載のため 1.0 として扱う。
  // 2026-12-03 日次追加の unitprice／biorhythm も未記載のため 1.0 として扱う。
  // 2026-12-04 日次追加の3本（packs/daily6）は新規のため 1.0。
  // 2026-12-05 日次追加の3本（packs/daily7）は新規のため 1.0。
  studylog: "1.1",
  // 2026-12-06 日次追加の3本（packs/daily8）は新規のため 1.0。
  vocab: "1.1",
  packlist: "1.1",
  // 2026-12-07 日次追加の3本（packs/daily9）は新規のため 1.0。
  kanban: "1.1",
  mealplan: "1.1",
  // 2026-12-08 日次追加の3本（packs/daily10）は新規のため 1.0。
  mindmap: "1.1",
  // 2026-12-09 日次追加の3本（packs/daily11）は新規のため 1.0。
  // 2026-12-10 日次追加の3本（packs/daily12）は新規のため 1.0。
  // 2026-12-11 日次追加の3本（packs/daily13）は新規のため 1.0。
  moonphase: "1.0",
  // 2026-12-12 日次追加の3本（packs/daily14）は新規のため 1.0。
  // 2026-12-13 日次追加の3本（packs/daily15）は新規のため 1.0。
  // 2026-12-14 日次追加の3本（packs/daily16）は新規のため 1.0。
  // 2026-12-14 自己改善ループ追加の3本（packs/daily17）は新規のため 1.0。
  poilog: "1.0",
  furusato: "1.0",
  // 2026-12-14 自己改善ループ追加の3本（packs/daily18）は新規のため 1.0。
  // 2026-12-15 日次追加の3本（packs/daily19）は新規のため 1.0。
  // 2026-12-16 日次追加の3本（packs/daily20）は新規のため 1.0。
  // 2026-12-17 日次追加の3本（packs/daily21、ハブ内セクション）は新規のため 1.0。
  // 2026-12-19 日次追加の3本（packs/daily22）は新規のため 1.0。
  daycounter: "1.1", // 1.1 (2026-12-24, daily rotation): see packs/daily22 improvements.
  sleepcalc: "1.1", // 1.1 (2026-12-24, daily rotation): see packs/daily22 improvements.
  decisionwheel: "1.1", // 1.1 (2026-12-24, daily rotation): see packs/daily22 improvements.
  // 2026-12-21 日次追加の3本（packs/daily23）は新規のため 1.0。
  postage: "1.1", // 1.1 (2026-12-28, daily rotation): simplified registered mail, Letter Pack option guard, cheapest-type comparison, weight-tier margin, weight quick chips
  karaokelist: "1.1", // 1.1 (2026-12-28, daily rotation): sing count/last-sung, sorting, delete undo, duplicate guard, random avoids repeat
  mahjongscore: "1.1", // 1.1 (2026-12-28, daily rotation): honba + deposited riichi sticks, kiriage mangan toggle, 20/25 fu validity warnings, history total/delete
  // 2026-12-23 日次追加の3本（packs/daily24）は新規のため 1.0。
  dewpoint: "1.1", // 1.1 (2026-12-30, daily rotation): wet-bulb temp, 2C-margin humidity limit / needed surface temp, comfort range advice
  parkingfee: "1.1", // 1.1 (2026-12-30, daily rotation): partner discount %, minutes until next fee rise
  haikucount: "1.1", // 1.1 (2026-12-30, daily rotation): senryu/tanka modes, kireji detection, seasonal-word dedup, small-kana mora fix
  // 2026-12-25 日次追加の3本（packs/daily25）は新規のため 1.0。
  otoshidama: "1.0",
  dofcalc: "1.0",
  bpmdelay: "1.0",
  // 2026-12-27 日次追加の3本（packs/daily26）は新規のため 1.0。
  evrange: "1.0",
  bakerspercent: "1.0",
  fukubukuro: "1.0",
  // 2026-12-29 日次追加の3本（packs/daily27）は新規のため 1.0。
  thawtime: "1.0",
  pipefreeze: "1.0",
  sobaamount: "1.0",
  // 2026-12-31 日次追加の3本（packs/daily28）は新規のため 1.0。
  mochicalc: "1.0",
  sunrise: "1.0",
  karuta: "1.0",
  // W7 P1 batch (2026-11-26): taskmanager drops the fake random
  // meters for measured FPS / JS heap / uptime; about is rewritten in
  // Japanese with live app count + build info; calculator gains
  // parentheses, keyboard input and persistent history.
  taskmanager: "1.6", // 1.6 (2026-12-18, A-2): 実行ポリシーパネル（ウィンドウの休止状態の見える化）。1.5 は Wave 5: システム状態パネル（SW・Linux・経路）と全ウィンドウ強制終了
  about: "1.5",
  // 1.5 (2026-12-06, daily rotation): % key, 8%/10% tax-rate
  // switch (new key webos.calculator.taxrate.v1), history CSV
  // copy and history sum/average.
  calculator: "1.6",
  // 1.5 (2026-12-09): per-OS calendar dresses (CalendarDress.tsx) —
  // iOS / iPad / macOS / Windows / GNOME / Google Calendar layouts.
  // Data and behaviour unchanged (webos.calendar.v1).
  // 1.7 (2026-12-18, A-3): Spotlight の予定検索から該当の日へジャンプできるように。
  calendar: "1.7",
  camera: "1.6",
  snip: "1.0",
  aiconcierge: "1.3",
  // 2026-12-18 (feature batch A-1): routines — timed / manual
  // step sequences built from the OS's existing parts.
  routines: "1.0",
  // Wave 4 (2026-12-13): キラーアプリ第2便
  mediaconvert: "1.0",
  pdfworkbench: "1.0",
  offlineai: "1.0",
  emulator: "1.0",
  airdrop: "1.2",
  remote: "1.0",
  rss: "1.1",
  whiteboard: "1.0",
  slides: "1.1",
  party: "1.0",
  // Wave 5 (2026-12-13): 新作アプリ第3便
  videoeditor: "1.0",
  voicechanger: "1.0",
  webclipper: "1.0",
  ebook: "1.0",
  model3d: "1.0",
  gadget: "1.0",
  appstudio: "1.0",
  qrcode: "1.5", // 2026-12-14 二巡目: イベント・地図の種類追加、コントラスト比チェック、見た目プリセット
  memory: "1.7",
  worldclock: "1.4", // 二巡目B01（2026-12-04）: 計算プリセット（税込・税抜・割引・逆算・ポイントを元の数でワンタップセット）・履歴のCSVコピー・履歴タップコピーを追加
  // W8 batch1 (2026-11-27): money pack — inputs persist on-device,
  // loan gains a yearly balance chart, compound a yearly bar chart,
  // splitbill rounding modes (ceil/round/floor), expense gains a
  // day field + previous-month comparison + CSV export, and
  // taxcalc/discount/savings gain result copy buttons.
  expense: "1.4", // 1.4 (2026-12-03, D00): WebUI-kit redesign (AppHeader/Tabs, light+dark cards/lists)
  loan: "1.5",
  compound: "1.5",
  taxcalc: "1.5",
  splitbill: "1.7",
  discount: "1.5",
  savings: "1.5",
  // W8 batch2 (2026-11-27): health pack — tdee/bodyfat/pace inputs
  // persist, bodyfat gains a measurement history, pace gains
  // distance presets + per-km split table, weightlog shows deltas,
  // bplog shows a recent-7 average, waterlog shows the past 7 days,
  // sleepcalc makes the fall-asleep latency selectable, breathing
  // gains 3 patterns (4-4-4-4 / 4-7-8 / 4-2-6) + a lifetime counter.
  tdee: "1.4",
  weightlog: "1.4",
  waterlog: "1.4",
  breathing: "1.4",
  // W8 batch3 (2026-11-27): text pack remainder — diff gains
  // add/remove/change kinds + line numbers + persistence, wordfreq
  // gains totals + show-all + CSV copy, regex gains capture-group
  // display + a replacement preview, morse gains a reverse
  // (code -> text) input + copy, dummytext gains a generic
  // business-style source + paragraph breaks + char count.
  diff: "1.5", // 二巡目B01（2026-12-09）: 空行を無視・差分の種類フィルター（変更/追加/削除）・比較履歴（保存/復元、新規キー webos.diff.history.v1）を追加 // 二巡目B01（2026-12-09）: 最低出現回数フィルター・単語クラウド表示・単語の長さ分布を追加
  regex: "1.5", // 二巡目B01（2026-12-10）: フラグ y/d＋マッチ位置表示・パターンのお気に入り（新規キー webos.regex.favorites.v1）・JSスニペット生成を追加 // 二巡目B02（2026-12-13）: 音程（周波数）調整（新規キー webos.morse.freq）・信号タイムライン表示・逆変換入力の音と光での再生を追加 // 二巡目B02（2026-12-13）: 単語単位モード・文ごとに改行トグル・読了時間目安と原稿用紙換算の統計を追加（opts への項目追加のみ）
  // W8 batch4 (2026-11-27): calc pack remainder — all inputs
  // persist; scicalc gains a history, primes gains factorisation,
  // equation shows complex roots, gcdlcm takes a third number,
  // fraction shows mixed numbers, baseconv gains digit counts +
  // copy-all.
  scicalc: "1.6", // セキュリティ修正（2026-12-18）: 式の評価を new Function から安全な式パーサー（lib/safeMath）へ置換
  // （旧 1.5 の変更履歴）二巡目B01（2026-12-03）: メモリ（MC/MR/M+/M-）・クイック演算（x²/x³/10^x/1/x等）・結果から続ける を追加 // 二巡目B01（2026-12-03）: 基数演算（同進数での四則演算）・BCD変換・グレイコード変換を追加 // 二巡目B01（2026-12-04）: 変換履歴のタップ復元・範囲一覧表（開始〜終了指定・コピー）・4択クイズ（スコア記録）を追加 // 二巡目B01（2026-12-02）: 循環小数→分数・分数の並べ替え比較・結果の引き継ぎを追加 // 二巡目B01（2026-12-05）: 解と係数の関係（和・積＋検算）・例題プリセット4種・履歴のCSVコピーとタップ係数復元を追加 // 二巡目B01（2026-12-05）: ソフィー・ジェルマン／セクシー素数判定・範囲の統計（密度・最大ギャップ・双子ペア数）・判定履歴のCSVコピーを追加 // 二巡目B01（2026-12-08）: 分数の約分・通分（和・差つき）・ベズーの等式・履歴CSVコピーとタップ復元を追加 // 二巡目B01（2026-12-02）: 未知数の位置選択・合計の比分配・パーセント⇔比変換を追加
  // W8 batch5 (2026-11-27): time pack remainder — countdown gains
  // a multi-event list, agecalc shows era/zodiac, datecalc gains
  // day addition, tzconvert takes a date, multitimer gains +1min,
  // chessclock gains a Fischer increment + persisted settings.
  // W8 batch6 (2026-11-27): life pack remainder — habit gains a
  // 7-day completion count, booklog gains memos + a yearly count,
  // duedate persists + stage notes, petage gains dog size classes,
  // wareki gains reverse (era -> western) conversion, cooking
  // gains teaspoon + more ingredients; all inputs persist.
  habit: "1.4",
  booklog: "1.4",
  wareki: "1.4",
  // W8 batch7 (2026-11-27): dev pack remainder — hash gains an
  // expected-value match check, uuid gains a no-hyphen option,
  // pwcheck lists concrete improvement tips, gradient gains
  // radial mode, asciiart gains glyph choices, barcode persists
  // its input. (pwcheck input itself is never persisted.)
  hash: "1.5", // 1.5 (2026-12-16, daily rotation): file hash drag & drop + all-algorithm file hashes, HMAC algorithm choice (SHA-256/384/512), hash value identification by length/format
  uuid: "1.4", // 1.4 (2026-12-18, daily rotation 2nd round B02): v1 (time-based) generation, bulk validation (valid-only copy + invalid line numbers), CSV export of generated list, v1 timestamp decoding in validator
  pwcheck: "1.5", // 1.5 (2026-12-18, daily rotation 2nd round B02): year/date pattern detection, batch label distribution + CSV copy, passphrase strength estimator (word count x vocabulary size)
  htmlpreview: "1.4", // 1.4 (2026-12-20, daily rotation 2nd round B02): find & replace-all, quick lint check (img alt, deprecated tags, inline handlers, duplicate ids, missing title)
  gradient: "1.5", // 1.5 (2026-12-20, daily rotation 2nd round B02): repeating gradient toggle, Tailwind arbitrary-value output, harmony palettes from color 1 (complementary / analogous / triadic)
  asciiart: "1.4", // 1.4 (2026-12-22, daily rotation 2nd round B02): invert (glyph/space swap), horizontal stretch 1-3x, markdown code-block copy, output stats (rows / max width / chars)
  barcode: "1.5", // 1.5 (2026-12-22, daily rotation 2nd round B02): EAN-8 support (7-digit auto check digit / 8-digit verify), bulk success/failure summary + copy successful labels
  // W8 batch8 (2026-11-27): learn pack remainder — flashcards
  // gain known/still-learning marks with progress, mathdrill
  // persists a best score per operation, periodictable gains
  // search, typingtest gains Japanese sentences (scored in
  // chars/min) and per-sentence bests. prefquiz/capitalquiz
  // move to 1.1 on the refreshed shared Quiz (best + review
  // queue, verified live).
  flashcards: "1.5", // Wave 5: 忘却曲線（SM-2）復習スケジューリング
  periodictable: "1.4",
  typingtest: "1.5",
  // W8 batch9 (2026-11-27): fun pack — omikuji keeps a result
  // history, bingo persists the game and shows reach lines,
  // teamsplit persists the team count and copies results,
  // scoreboard gains +5, voicerec gains per-recording download,
  // tts persists text/rate and gains pitch, emoji gains a
  // combination tray and 16 more emoji.
  omikuji: "1.4",
  scoreboard: "1.4",
  voicerec: "1.4",
  tts: "1.4",
  emoji: "1.4",
  // W8 batch10 (2026-11-27): standalone singles — clock gains
  // stopwatch laps, a weekday display and a persisted alarm;
  // todo gains optional due dates with overdue highlighting;
  // pomodoro persists session count and a per-day focus log;
  // dice persists roulette items and roll history; the unit
  // converter gains area/volume categories and persisted state;
  // passwordgen persists its settings (never the passwords) and
  // gains an ambiguous-character exclusion option.
  // 1.5 (2026-12-09): per-OS clock dresses (ClockDress.tsx) — iOS /
  // iPad / macOS / Windows / GNOME / Google Clock layouts with the
  // real apps' four sections. State keys unchanged.
  clock: "1.6",
  todo: "1.6",
  pomodoro: "1.5",
  dice: "1.7",
  // 1.5 (2026-12-07, daily rotation): fuel-economy + torque
  // categories, a quick conversion table for the current pair,
  // and history CSV copy.
  unitconverter: "1.7", // Wave 6: 進数・色コードカテゴリをハブに追加
  // 1.5 (2026-12-15, daily rotation): custom symbol set (persisted in
  // the existing v1 config), de-duplicated batch generation with a
  // text download, and a Japanese (romaji) phrase mode with an
  // entropy readout.
  passwordgen: "1.5",
  // W8 batch11 (2026-11-27): game score unification — a shared
  // score store (webos.scores.v1: best / plays / win-loss) in
  // packs/shared.tsx; the five standalone games (snake, 2048,
  // breakout, othello, minesweeper) record into it and show a
  // common stats line. Legacy per-game best keys seed the store.
  // W8 batch12 (2026-11-27): games1 pack joins the unified score
  // store — simon migrates its best, lights-out / hanoi record a
  // fewest-moves best, mastermind / hangman / wordle / sudoku /
  // nonogram record win-loss into webos.scores.v1.
  // W8 batch13 (2026-11-27): games2 pack joins the unified score
  // store — gomoku / connect4 / pong / blackjack record win-loss,
  // slots records per-spin results, flappy / mole / highlow migrate
  // their bests (blackjack's old win counter is seeded across).
  // W8 batch14 (2026-11-27): games3 pack joins the unified score
  // store — slide puzzle / flood / peg solitaire record a
  // fewest-moves (or fewest-left) best, colour match / reaction /
  // aim / stacker / odd-one-out / number memory migrate their
  // legacy best keys into webos.scores.v1.
  // W8 batch15 (2026-11-27): games4 pack joins the unified score
  // store — grid memory / yacht / shooter / stroop migrate their
  // bests, tic-tac-toe and war seed their old {w,l,d} counters
  // across, dots & boxes records win-loss, baccarat / roulette
  // record per-round results.
  // W8 batch16 (2026-11-27): image pack — the filter app gains
  // brightness/contrast sliders and persists its choices, resize
  // and convert persist their settings, convert shows the output
  // size, pixel art gains undo, the colour picker keeps a history
  // of picked colours, collage persists its column count and can
  // remove single images.
  // W8 batch17 (2026-11-27): music pack — metronome persists
  // BPM/beats and gains tap tempo, piano gains an octave shift
  // and a played-notes history, drum pad demo beat tempo is
  // adjustable and persisted, tuner gains a reference-tone
  // player, pitch training gains streak/accuracy and a
  // white-keys-only mode, ambient gains per-sound volume and a
  // stop-all button.
  // W8 batch18 (2026-11-27): media2 pack — image viewer gains
  // a slideshow and arrow-key navigation, video player persists
  // its rate and gains ±10s skip + loop, audio player persists
  // its rate and gains repeat-all, PDF viewer gains drag & drop
  // and a wide-view toggle, QR reader history now persists,
  // screen recorder persists its mic setting.
  // W8 batch19 (2026-11-27): system2 pack — monitor gains a
  // copy-summary button, storage gains a key filter, battery
  // history now persists, network keeps its last measurements,
  // permission request results persist, sensors keep the last
  // position with a copy button, AV check remembers the camera.
  // W8 batch20 (2026-11-27): system3 pack — clipboard history
  // and speech memos gain search, notification center gains an
  // unread-only filter, recents gain a by-count sort, sticky
  // notes gain a delete-all-empty action, eyedropper shows RGB.
  // (quicksettings and backup were reviewed and already complete.)
  // W8 batch21 (2026-11-27): osapps/files2 — wallpaper studio
  // remembers its pattern and colors, the vault gains entry
  // search and a password generator, trash gains name search,
  // zip tool remembers the archive name. (users and vfiles were
  // reviewed and already complete.)
  // W8 batch22 (2026-11-27): single-file apps — BMI keeps its
  // inputs and shows the gap to the ideal weight, color tools
  // keep the color and gain favorites, text tools keep the
  // draft, JSON formatter keeps input/indent and gains key
  // sorting, paint gains undo and keeps pen settings, markdown
  // gains a character count and .md download. (codeeditor was
  // reviewed and already complete.)
  // W8 batch23 (2026-11-27): prod/daily1 packs — sokoban joins
  // the unified score store, shopping list gains a budget with
  // an over-budget warning, interval timer gains presets,
  // cipher settings persist, contacts search also matches
  // phone/email/memo, spreadsheet shows its used-cell count.
  sokoban: "1.6",
  shoppinglist: "1.5",
  contacts: "1.5",
  spreadsheet: "1.5",
  bmi: "1.5",
  colortools: "1.6", // 1.6 (2026-12-16, daily rotation): tone (grayish) palette, whole-palette color-vision simulation, Tailwind/SCSS/JSON/Android XML palette export
  texttools: "1.5", // 二巡目B01（2026-12-08）: 分析タブ（文字種の内訳・文の統計）・大小文字反転とROT13・数値順ソートを追加
  // 1.5 (2026-12-15, daily rotation): path extraction, TypeScript
  // type generation, and a structural JSON diff against a second
  // document. Existing storage keys unchanged.
  jsonformatter: "1.5",
  devconsole: "1.0", // 2026-12-15: Chrome DevTools風コンソール（新規）
  paint: "1.5", // Wave 6: レイヤー対応（追加・統合・レイヤー別undo）
  // 1.5 (2026-12-07, daily rotation): document duplication,
  // export-all-documents download, and a persisted editor/preview
  // font-size switch (new key webos.markdown.fontsize.v1).
  markdown: "1.5",
  wallpapers: "1.6", // Wave 6: テーマ＆効果音パックの書き出し・読み込み
  vault: "1.5",
  trash: "1.5",
  ziptool: "1.5",
  clipboardhist: "1.4",
  notifcenter: "1.6", // 1.6 (2026-12-18, B-1): アプリ別ミュート・あとで（スヌーズ）・アプリを開く操作と、アプリ別の通知一覧を追加。1.5 は Wave 5: スケジュール通知
  recentapps: "1.4",
  stickynotes: "1.4",
  speechmemo: "1.4",
  eyedropper: "1.4",
  sysmonitor: "1.5",
  storageinfo: "1.4",
  battery: "1.5", // 1.5 (2026-12-18, A-2): バッテリー購読を lib/power に一元化、非表示中はサンプリング休止
  // 1.2 (2026-11-27, feedback): speed test accuracy rework — the
  // old single ~2MB one-shot read mostly measured slow-start.
  // Now: Cloudflare speed-test endpoints, adaptive payload sizing,
  // 2 parallel streams, steady-window rating, 3-run median, plus
  // an upload measurement; same-method same-origin fallback.
  network: "1.6",
  permissions: "1.4",
  sensors: "1.5",
  avcheck: "1.4",
  imgview: "1.5",
  videoplayer: "1.7",
  audioplayer: "1.6",
  pdfview: "1.4",
  qrscan: "1.5",
  screenrec: "1.5",
  metronome: "1.4",
  piano: "1.4",
  drumpad: "1.4",
  tuner: "1.4",
  ambient: "1.5", // Wave 4: 焚き火・カフェ雑音と名前付きプリセット追加
  imgfilter: "1.4",
  imgresize: "1.5",
  imgconvert: "1.5",
  pixelart: "1.5", // Wave 4: フレームアニメーション＋スプライトシート書き出し
  collage: "1.4",
  gomoku: "1.4",
  blackjack: "1.4",
  sudoku: "1.4",
  snake: "1.5", // 1.5 (2026-12-18, A-2): 実行ポリシー opt-in（非表示中はゲームを一時停止）
  // 1.1 (2026-11-27): the frame was refused on the user's device —
  // not by XFO/CSP (none sent; re-measured) but by the shell's
  // COEP: credentialless vs a CORP-less cross-origin page. The
  // iframe now opts into credentialless mode (attribute set before
  // src, the TikTok player's proven pattern) and a stalled load
  // surfaces an honest notice instead of a silent blank pane.
  // 1.0 (2026-11-27): new preinstalled game — unboring-studio's
  // HTML5 title framed directly (no XFO/CSP on GitHub Pages).
  oonabe: "1.4",
  game2048: "1.4",
  breakout: "1.5", // 1.5 (2026-12-18, A-2): 実行ポリシー opt-in（非表示中は描画ループを停止）
  othello: "1.4",
  minesweeper: "1.5", // 1.4 (2026-12-03, D00): WebUI-kit redesign of surrounding UI (header/tabs/status cards, light+dark); board unchanged // 二巡目B01（2026-12-10）: パラメータの名前順ソート・重複削除・JSONコピー・エンコードが必要な文字の検出を追加 // 二巡目B02（2026-12-11）: 名前付きエンコード方式・未知エンティティ警告・エンティティ一覧の検索を追加 // 二巡目B02（2026-12-11）: 列ごとの集計・行番号列・空セル埋めを追加 // 二巡目B02（2026-12-12）: 変換対象を英字・数字に分離、変換プリセット保存、変換後の内訳とバイト数表示を追加 // 二巡目B02（2026-12-12）: ローマ字の表記方式（ヘボン式／訓令式）・長音の書き方（母音繰り返し／ハイフン／マクロン）・変換履歴CSVを追加
  // 2.0 (2026-11-26, dl-fix1): downloads that used to slip through to
  // Chrome (no Content-Disposition, blob: links, clicks before the
  // hook landed) are captured, proxied URLs no longer hang the
  // fetch, fetches time out instead of stalling at 0 B, and service
  // apps save through the same folder pipeline.
  // 2.1 (2026-11-26, dl-stream1): downloads stream straight into the
  // save folder (File System Access writable stream), so there is no
  // size limit when a folder is configured; the VFS mirror copy is
  // kept for files up to 32 MB only.
  // 2.2 (2026-11-26, engine-lock1): a manually picked proxy engine is
  // now a lock — per-host memory, static defaults and the automatic
  // fallback no longer override it; 「自動」 in the same select
  // releases the lock.
  // 2.3 (2026-11-27, chrome-ui1): Chrome-style redesign — trapezoid
  // tab strip with flared active tab, round omnibox with the star
  // inside, Chrome-like ⋮ dropdown menu, bookmarks bar and a
  // bottom-left status bubble; light/dark follow the OS scheme.
  // All 2.2 behavior (engine lock, streaming downloads, per-host
  // memory) is unchanged.
  // 2.4 (2026-11-27, origin-isolation1): proxied pages now render on
  // a dedicated proxy origin (web-os-proxy.pages.dev) inside a host
  // frame, fully separated from this origin's storage and DOM — a
  // page opened through the proxy can no longer read the OS's own
  // localStorage or document (the audit finding this closes). All
  // browser behavior (engines, engine lock, downloads, recovery) is
  // unchanged; proxied sites' login cookies start fresh on the new
  // origin.
  // 2.7 (2026-11-30, open-retry1): the transports now absorb a
  // transient Wisp uplink open failure inside the mux worker
  // (public/relay/open-retry.mjs): on the engine's uplink connect
  // error the inner client is rebuilt and the request replayed, at
  // most twice with short backoff — the 2026-11-30 13:41 incident,
  // where a single "websocket did not open" during self-hosted's recovery
  // congestion surfaced as a UV error page, now resolves invisibly.
  // Exhausted retries propagate the original error into the existing
  // heal → engine-fallback sequence, unchanged.
  // 2.9 (2026-12-02, ig-site-form1): the Browser's proxy frame now
  // uses the Instagram official-site tab's form — autoHeal (the
  // host's lifetime UV-error heal, previously service/scratch
  // only) plus the same `allow` permissions (autoplay, fullscreen,
  // clipboard-write, microphone, camera, encrypted-media) — so a
  // login on an official site (Instagram in particular) completes
  // in the Browser the same way it does in the Instagram app's
  // site tab. Bridge stays "browser" (its download / find /
  // reader hooks are host browser-mode features); proxied login
  // cookies live at the proxy origin, so sessions survive the
  // per-tab frame remount as before.
  // 2.10 (2026-12-02, status-plain1): the bottom-left status bubble
  // (and the not-ready placeholder) speak plainly outside developer
  // mode — "✅ 準備完了" only on the normal route, one plain line
  // ("予備経路で接続中のため、一部のサイトが開かない可能性があります")
  // on the backup route / Cloudflare-only flavor, "⏳ 準備中…" while
  // starting, and a short plain error with a retry button. No
  // endpoint URLs, engine names or raw error text. Developer mode
  // (main build only) keeps the detailed readout verbatim.
  // 2.11 (2026-12-03, botwall1): bot-wall guidance banner. When a
  // search engine answers with its bot check instead of results
  // (Bing's challenge page, Google's /sorry/, DuckDuckGo's anomaly
  // challenge — detected shell-side from the host's probes, see
  // lib/botWall.ts), a plain-language banner explains what happened
  // and offers a reload or the same search reopened in another
  // engine. The detected wall kind is shown only in developer mode.
  // 2.14 (2026-12-08, browse-path1): a second, Wisp-independent
  // communication path. The relay Worker gained a general browsing
  // endpoint (/browse, server-side fetch with the bridge route
  // policies enforced there); the Browser's menu gains a 「通信経路」
  // selector — 自動 (Wisp first, automatic failover to the relay
  // path when a Wisp leg fails), Wisp (fixed, legacy behavior),
  // リレー (relay first, Wisp fallback). WebSockets still ride
  // Wisp in every mode; the relay path's limits are stated in the
  // UI where the mode is picked and in the status bubble.
  browser: "2.20", // Wave 6: タブストリップのOS別スキン化＋ブラウザツールの収納
  // 1.1 (2026-11-27, origin-isolation1): same separation as the
  // browser — the proxied document moved to the proxy origin.
  scratch: "1.6",
  // 1.6 (2026-12-05): renamed from 「おちゃに話す」 to "Muse" (id unchanged).
  ocha: "1.7",
  // 2.5 (2026-11-28): the official YouTube Data API v3 becomes the
  // first route for search / trending / related / metadata
  // (browser-direct from the Web OS origins — the key is
  // referrer-restricted; results cached on-device with TTLs so the
  // small search quota is not re-spent; quota/API errors fall back
  // automatically to the 2.3 instance routes). Playback unchanged.
  // 2.3 (2026-11-28): real-device fix #2 — on the user's home
  // network every Piped API host failed direct (HTTP 500 / timeout /
  // no connection, per-client-IP behaviour), and 2.1's single 20s
  // budget starved Invidious entirely. API calls now dual-path
  // (direct + Web OS relay) with relay-first learning, budgets are
  // per provider group, the watchdog is progress-aware, and the
  // per-host result panel covers both groups with per-path reasons
  // (see apps/YouTubeApp.tsx). (2.2 was the i18n mass bump.)
  // 2.1 (2026-11-28): real-device fix — the nocookie embed was
  // blocked by the shell's COEP (ERR_BLOCKED_BY_RESPONSE) and now
  // loads via a credentialless iframe; MP4 sources grew to 30 hosts
  // raced in parallel waves with cooldowns and a ~20s cap before
  // the embed takes over (see apps/YouTubeApp.tsx).
  // 2.0 (2026-11-27): graduated from the proxy wrapper to a real
  // app — keyless search + MP4 playback via public Piped /
  // Invidious instances, with the youtube-nocookie embed as the
  // fallback player.
  // 2.11 (2026-11-30): channel subscriber counts on video cards,
  // the player's channel line and Shorts overlays (official
  // channels.list, batched up to 50 ids per call, 12h on-device
  // cache; hidden counts render nothing).
  // 2.12 (2026-12-01, B11): search history, on-device channel
  // subscriptions, local playlists with sequential playback, a
  // link copy action, Watch Later clear-all + sort order, and a
  // history filter + export. Playback routes unchanged.
  // 2.13 (2026-12-02): Shorts recommendations go algorithmic — a
  // Shorts-only interest picker (soft reference: up to two seeds
  // join the rotation, small capped ranking bonus, never a filter)
  // plus on-device behavioural signals (lib/feedAlgo) re-rank the
  // assembled feed.
  // 2.15 (2026-12-02): the Shorts content language is now
  // user-pickable in the Shorts preferences panel (the six OS
  // languages, or "auto" = follow the detected language, which
  // stays the default). Seeds, relevanceLanguage, the title
  // ranking and the language-scoped caches all follow the pick,
  // and switching re-seeds the feed in the new language.
  // 2.17 (2026-12-04): Shorts playback defaults to the embed
  // (owner instruction); the direct MP4 route is now only the
  // failover when the embed cannot play (API onError, or no
  // sign of life within the failover budget). The 2.16
  // stop-on-deactivate behaviour is unchanged.
  // 2.20 (2026-12-08): all 15 official-list Piped hosts are back
  // in the rotation on owner instruction ("一回また全部入れて
  // みて"), the two measured-alive hosts first — the 2026-12-08
  // re-measurement found the other 13 still dead, but wave
  // racing + the 30-min dead cooldown keep them from slowing
  // the normal case, and any revived host is picked up again.
  youtube: "2.22",
  youtubemusic: "1.4",
  // 2.2 (2026-11-29): the おすすめ feed's primary route is now
  // the external API twitterapi.io (Top search via the relay
  // Worker's /xapi gateway; the key never ships in the bundle).
  // Full engagement metrics (views / likes / reposts) rank the
  // feed; the 2.1 Yahoo-edited feed remains as the automatic
  // fallback for when the credit-metered route is unavailable.
  // 2.1 (2026-11-29): おすすめ (For You) tab added as the default
  // view. X's own For You timeline is not guest-accessible (measured:
  // HomeTimeline/HomeLatestTimeline return a bare 404 for guest
  // tokens), so the tab is an editorial feed this app builds from
  // Japan trends + popular posts, labeled as such in the UI (see
  // apps/XApp.tsx).
  // B11 (2026-12-01): on-device bookmarks / likes / follows /
  // mutes, search history, text size, feed pins and an image
  // lightbox across the service apps; the wrapper-shell apps
  // (YouTube Music / ChatGPT / Mercari / Gmail / Drive / pixiv /
  // note / Reddit) gained a shared panel (quick links, keyword
  // search shortcuts, favourites, history, start-page choice,
  // display mode, URL copy, per-service memo). Data routes and
  // the niconico hybrid player split are unchanged.
  // 2.5 (2026-12-02): the おすすめ feed is ranked on-device —
  // picked interest topics act as a ranking weight (never a
  // filter) and widen the candidate pool, and on-device behaviour
  // signals (local likes / bookmarks / opens, shown-and-ignored
  // decay) learn a per-topic affinity that blends into the order.
  // No picks and no signals keeps the historical order.
  x: "2.7",
  chatgpt: "1.3",
  twitch: "2.3",
  mercari: "1.3",
  spotify: "2.3",
  googlemaps: "2.2",
  gmail: "1.3",
  googledrive: "1.3",
  amazon: "2.2",
  niconico: "2.3",
  pixiv: "1.3",
  note: "1.3",
  yahoo: "2.2",
  reddit: "1.3",
  // 1.0 (2026-12-03): new proxy-wrapper app (generic ServiceApp,
  // discord.com/app through the proxy). Ships on the main-route
  // flavors only — excluded from the CF flavor, whose route fails
  // the initial load (see services.ts).
  discord: "1.0",
  // 1.0 (2026-12-11): proxy-wrapper game app (generic ServiceApp,
  // yoshitakeapp.com/games/uwaki-jinmon through the proxy).
  uwakijinmon: "1.0",
  // 1.0 (2026-12-20): new proxy-wrapper app (generic ServiceApp,
  // poki.com/jp through the proxy). Ships preinstalled (see
  // lib/installedApps DEFAULT_INSTALLED_ALL).
  poki: "1.0",
  // 1.0 (2026-12-22): new dedicated proxy app (owner request) —
  // type a URL, get the page through the existing proxy stack
  // (ProxyFrame bridge "browser": Ultraviolet/Wisp + relay /browse).
  // No relay or gate changes; the standing route policies
  // (youtube/tiktok site route needs Pro, muse hosts 403) apply
  // unchanged. Ships preinstalled (see lib/installedApps
  // DEFAULT_INSTALLED_ALL).
  webproxy: "1.0",
  // 2.0 (2026-11-26, W2): OS updates are fetched automatically in
  // the background while online (no confirmation card), applied
  // automatically and land on restart; all notifications unified
  // at the bottom right (new OS toast stack).
  // 3.0 (2026-12-15): bulk "download everything" — one tap installs
  // every not-yet-installed catalogue app through the same warm +
  // install route as a single install, with live progress, cancel,
  // and a success/failure summary with retry (lib/bulkDownload).
  appstore: "3.2",
  // Graduated from proxy wrappers to real API apps on 2026-11-26.
  github: "2.6",
  // 2.3 (2026-11-26, W3): table of contents, live search
  // suggestions, font size (3 steps), image lightbox, ja/en switch,
  // related articles (morelike); footnote anchors stay in-app.
  wikipedia: "2.8",
  bluesky: "2.10",
  // 2.1: oEmbed via the native-TLS relay + credentialless player
  // iframe (COEP blocked the plain embed) + short-link resolution.
  // 3.0: scrollable no-login "For You" feed (tikwm feed API +
  // direct CDN mp4 playback); the URL player stays as a tab.
  // 3.1: region-aware feed (device location default + selector,
  // client-side region filter) + playback speed (0.5-2x) and a
  // seekable progress bar.
  // 3.4 (2026-11-27): interest picker offers the shared 50 genres
  // (lib/genres.ts, same list as Instagram — ゲーム and IT・PC
  // included) with grouping + filter; title matching for the
  // ranker uses the same shared keyword sets. Saved picks are
  // genre names, format unchanged from the 12-genre era.
  // 3.5 (2026-11-27): speed + dead-upstream pass — hedged feed
  // batches (direct 6s / relay 7s, relay joins at 3s), max 6
  // batches, hard pool deadline (12s initial), quota short-
  // circuit, stale-while-revalidate boot cache.
  // 3.6 (2026-11-27): feed batch hard cap (10s) — a batch now
  // settles even if one path's abort never lands.
  // 3.7 (2026-11-27): initial pool deadline tightened 12s -> 10s
  // (CF-edition cold verdict measured 12.1s, too close to the
  // ~12s promise; worst-case verdict is now ~10s).
  // 3.13 (2026-11-28): a fourth, keyless circuit (downloader
  // API -> direct CDN mp4) joins the backup circuit at feed
  // time and as the playback-first leg; the Blob download
  // drops its fixed 25s abort for a progress watchdog, and
  // failed slides show the reason + a next-video button.
  // 3.20 (2026-12-02): behavioural signals (lib/feedAlgo) join the
  // ranking — finished / half-watched / skipped slides and saves
  // accumulate per author/topic on-device and steer the order as
  // one ingredient next to likes and the picked genres.
  tiktok: "3.26",
  // 2.0 (2026-11-26, W6): graduated from the proxy wrapper to a real
  // no-login viewer — crawler-UA og/embed + Cobalt via the native-TLS
  // relay for media, Yahoo! JAPAN search for recommend/search.
  // 2.1 (2026-11-27): design overhaul mirroring the real app —
  // wordmark top bar, post-card feed, bottom tab bar (home / search
  // / reels / profile), carousel dots + swipe, profile stats row.
  // 2.2 (2026-11-27): working local likes (toggle + count + device
  // persistence, nothing sent out), author names recovered from
  // og:title when the description carries none (measured 3 of 4
  // posts), like-driven local re-ranking, first-launch interest
  // picker (re-editable from the profile tab).
  // 2.4 (2026-11-27): multi-source metadata — captioned embed is
  // the primary card source (author/caption/likes/media in one
  // fetch, stable in every probe round), OG demoted to fallback /
  // enrichment, Cobalt rotates over two instances, discovery falls
  // back to Yahoo web-search codes. Interest picker offers the
  // shared 50 genres (lib/genres.ts, same list as TikTok).
  // 2.5 (2026-11-27): speed pass — relay timeouts 25s->7s,
  // progressive card-by-card paint for feed/search/reels, hard
  // 12s initial-feed budget, bulk metadata skips the OG fallback.
  // 2.14 (2026-12-02): behavioural signals (lib/feedAlgo) join the
  // ranking — opened posts, reel watch outcomes and saves
  // accumulate per author/topic on-device and steer the order.
  // 2.16 (2026-12-08): the default genre-name constants were
  // t()-wrapped, so in every non-Japanese UI locale the discovery
  // keyword pool resolved empty and the feed/reels failed
  // instantly with zero network traffic. Canonical names now,
  // plus an empty-pool fallback in both loaders.
  instagram: "2.18",
  // Fixed offline rates replaced by live rates (open.er-api.com).
  currency: "2.3",
  // Local-app upgrades (2026-11-26): canvas samples -> real photos
  // (picsum.photos); synth-only player -> Audius streaming + search.
  photos: "2.4",
  music: "2.5",
  // i18n 6-language pass (2026-11-28): every app UI localized.
  whatsnew: "1.3",
  linux: "2.6", // Wave 6: 下部2段バー（バックアップ/特殊キー）の折り畳み
  // 1.0 (2026-12-08): first release — the wasmdroid embed
  // (external Android 17 / LineageOS runtime), restricted like
  // the Linux app.
  android: "1.0",
  // 1.2 (2026-11-30, daily rotation): new history / version / env
  // commands (history recall via ↑↓ and clear already existed);
  // help lists them.
  terminal: "1.4",
  // 1.2 (2026-11-29, daily rotation): search filter, pinning
  // (pinned notes sort first), duplicate and .txt download.
  // 1.5 (2026-12-06, daily rotation): note templates (meeting /
  // daily report / ToDo), find next/previous jump with hit count,
  // and export-all-notes download.
  notepad: "1.6",
  codeeditor: "1.6", // Wave 12: 入力補完（キーワード／文書内識別子／スニペット、最大8件、トグルは webos.codeeditor.completion）／2026-12-14 二巡目: アウトライン、行ブックマーク、選択範囲の変換
  devstudio: "1.6",
  musicstudio: "1.5",
  // 1.6 (2026-12-09): per-OS file dresses (FilesDress.tsx) —
  // Finder / iPad & iPhone Files / Explorer / Nautilus / Files by
  // Google / ChromeOS Files layouts. Handles and webos.files.* keys
  // unchanged.
  files: "1.7",
  // 1.3 (2026-11-30): optional cloud account in Settings — the user
  // profile and OS settings sync across devices (lib/cloudSync).
  // settings 1.5 (2026-12-02): デザイン（レイアウト）5テーマ選択と
  // 壁紙スタジオへの導線を追加。
  // 1.8 (2026-12-10, feedback): アクセシビリティ設定（文字サイズ・動きを減らす・コントラスト・透明度）を追加。
  settings: "2.8", // 2.8 (2026-12-21): 開発者ページにフィードバック確認パネルを追加（開発者モードON＋オーナー有効化端末のみ、relay が rx owner トークンで認証する読み取り専用）。2.7 は (2026-12-18, C群): 「アプリごとのデータ」節（C-2: アプリ別の使用量・書き出し・削除）を追加。2.6 は (2026-12-18, B群): 「既定のアプリ」節（B-2）・「ホットキー」節（B-4）・通知のアプリ別切替（B-1）・復元ポイントの週次作成と書き出し／差分（B-3）を追加。2.5 は (2026-12-18, A-2): 「実行ポリシー」節（見えていないウィンドウの休止／低残量の省電力）を追加。2.4 は // 2.4 (2026-12-16): 設定内検索が項目名（表示形式・24時間表示など）でもヒットするようキーワードを拡張。2.3 は外観に「デスクトップの表示形式」（タイル／アイコン）を追加。2.2 はカスタムアイコンの管理パネル（設定したアプリの一覧と既定への解除）。2.1 は Wave 12: 窓の見た目（影・角丸・最小化アニメ・シェイク・キーボードスナップ）・壁紙のぼかし/暗さ・デスクごとの壁紙
  // 1.2 (2026-11-29, daily rotation): next-12-hours strip with
  // precipitation probability, daily rain probability, feels-like
  // temperature and a last-updated timestamp.
  weather: "1.7",
  // 1.1 (2026-11-30, B03 renovation): fridge / worklog first explicit versions.
  fridge: "1.3",
  // 2026-11-29 daily additions (packs/daily2, version 1.0):
  // fridge (life), tournament (fun), worklog (time).
  // 1.1 (2026-11-30, B06 renovation): tournament first explicit version.
  tournament: "1.3",
  // 1.6 (2026-12-10, feedback): フィードバックへの画像添付（1枚、縮小して送信）に対応。
  feedback: "1.7",
  // 1.0 (2026-12-13, Wave 2.6): 応援ページ（新規・フリー、ゲートなし）。
  // 1.1 (2026-12-14, feedback): サポーターポイントの残高・履歴と
  // ポイントの説明（累積スコアで換金不可）を表示する節を追加。
  support: "1.2",
  // Wave 10 (2026-12-14)
  hubcalc: "1.0",
  // Wave 11 (2026-12-15)
  hubgame: "1.0",
  hublife: "1.0",
  hubtext: "1.0",
  hubdev: "1.0",
  hublearn: "1.0",
  keywallet: "1.0",
  hintseed: "1.0",
  docs3: "1.0",
  quizlab: "1.0",
  majority: "1.0",
  topicwatch: "1.0",
  deskbreak: "1.0",
  sellassist: "1.0",
  namebuilder: "1.0",
  // 1.0 (2026-12-13): 隠しアプリ「サポーターの小部屋」（広告ゲートの
  // リワードでアンロック。公開カタログには出さない）。
  supporterroom: "1.2",
  // 1.0 (2026-12-16): 隠しアプリ「Pro を有効化」（シェルの Pro
  // バナーの専用遷移先。公開カタログには出さない）。
  rxpanel: "1.0",
  achievements: "1.2", // 1.2 (2026-12-18, C-3): 「利用の記録」（連続日数・起動回数・保存量の推移）を追加
  users: "1.4",
  // 1.2 (2026-11-30, daily rotation): physical-pixel resolution,
  // touch support, network connection type and battery level added
  // to the info list (resolution / DPR / language / timezone /
  // online state were already shown).
  deviceinfo: "1.4",
  // 2026-11-30 daily additions (packs/daily3, version 1.0):
  // plantcare (life), subsc (money), seating (fun).
  vfiles: "1.5", // Wave 12: 渡すリンクのQR表示（入らない時はバイト数と代替手段を表示）
  quicksettings: "1.3",
  backup: "1.6", // セキュリティ修正（2026-12-18）: 復元キーを現ユーザーの相対キーに限定＋暗号化バックアップのKDFパラメータ検証
  // （旧 1.5）Wave 5: パスワード暗号化バックアップ＋VFS同梱
  ochako: "1.3",
  translate: "1.4",
  // 1.1 (2026-12-01, B12 renovation): newcalc pack — all 20 apps get a
  // design refresh (per-app accent header / KPI cards / sections) plus
  // 10+ practical features each (history, copy, persistence, and
  // domain tools). Existing storage keys keep their format. // 1.2 (2026-12-03, D00): WebUI-kit redesign (AppHeader/Tabs, kit CARD/KPI, light+dark)
  // 1.2 (2026-12-04, D12) WebUI-kit redesign: the 19 apps below
  // (vector…subnet) — Tabs/SEL mode switches, kit Kpi/Row hierarchy
  // with tabular-nums, light+dark paired colors, ROW-style lists.
  salary: "1.2",
  // 1.1 (2026-12-01, B13 renovation): newtool pack — all 20 apps get a
  // design refresh (per-app accent header / KPI cards / sections) plus
  // 10+ practical features each (history, copy, export, presets, and
  // domain tools). Existing storage keys keep their format.
  // 1.2 (2026-12-04, D13) WebUI-kit redesign
  decibel: "1.2",
  level: "1.2",
  compass: "1.2",
  ruler: "1.2",
  // 1.1 (2026-12-01, B14 renovation): newlife pack — all 20 apps get a
  // design refresh (per-app accent header / KPI cards / sections) plus
  // 10+ practical features each (search, filters, edit, CSV export,
  // statistics, and domain tools). Existing storage keys keep their
  // format; additions use new webos.newlife.* keys / optional fields.
  // 1.2 (2026-12-04, D14) WebUI-kit redesign
  medlog: "1.2",
  diary: "1.2",
  emergency: "1.2",
  trashday: "1.2",
  // 1.1 (2026-12-01, B15 renovation): newhealth pack (18 apps) and
  // daily3 pack (3 apps) — all 21 apps get a design refresh (per-app
  // accent header / KPI cards / sections) plus 10+ practical features
  // each (history, graphs, edit, CSV export, statistics, and domain
  // tools). Existing storage keys keep their format; additions use new
  // webos.newhealth.* keys / optional fields.
  // 1.2 (2026-12-04, D15) WebUI-kit redesign
  stretch: "1.2",
  workoutlog: "1.2",
  sleeplog: "1.2",
  calog: "1.2",
  subsc: "1.3",
  // 1.1 (2026-12-01, B16 renovation): newlearn pack (20 apps) — all 20
  // apps get a design refresh (per-app accent header / KPI cards /
  // sections). The shared quiz engine gains 12 features (question
  // count, time limit, hints, review mode, weak-question mode,
  // history + CSV export, progress/streak, rank, sound toggle,
  // resume, question list); vocablog and soroban gain 12 features
  // each of their own. Existing webos.learn.* keys keep their format;
  // additions use new webos.newlearn.* keys only.
  // 1.2 (2026-12-04, D16) WebUI-kit redesign
  // 1.1 (2026-12-01, B17 renovation): newgame1 pack (20 apps) — all 20
  // apps get a design refresh (per-app accent header / KPI cards /
  // sections) plus a shared base (sound toggle, play history with
  // stats, history CSV export) and 7-10 game-specific features each
  // (next/hold/ghost in tetris, undo + notation in chess/checkers/
  // mancala, save slots in dominosim/roomdeco, stages + trajectory
  // preview in ballbounce, etc.). Existing keys (webos.scores.v1,
  // webos.aquarium.fish.v1, webos.roomdeco.cells.v1) keep their
  // format; additions use new webos.newgame1.* keys only.
  // 1.2 (2026-12-04, D17) WebUI-kit redesign
  tetris: "1.2",
  sevens: "1.2",
  chess: "1.2",
  aquarium: "1.2",
  fireworks: "1.2",
  // 1.1 (2026-12-01, B18 renovation): newgame2 pack (20 apps) — all 20
  // apps get a design refresh (per-app accent header / KPI cards /
  // sections) plus a shared base (sound toggle, play history with
  // stats, history CSV export) and 8-9 game-specific features each
  // (difficulty/size options, hints, pause, combos, rank judgement,
  // tower upgrades in defense, prestige in idleclick, generations in
  // petgame, etc.). Existing keys (webos.scores.v1,
  // webos.fishing.collection.v1, webos.farming.v1, webos.idleclick.v1,
  // webos.petgame.v1) keep their format; additions use new
  // webos.newgame2.* keys and optional fields only.
  // 1.2 (2026-12-04, D18) WebUI-kit redesign
  fishing: "1.2",
  farming: "1.2",
  // 1.1 (2026-12-01, B19 renovation): newfun pack (20 apps) — all 20
  // apps get a design refresh (per-app accent header / KPI cards /
  // sections) plus a shared base (sound toggle, result history,
  // history CSV export) and 7-9 app-specific features each (weekly
  // graph & yesterday/tomorrow for daily fortunes, theme & guide for
  // tarot, group draw & slots for kuji, route animation & PNG export
  // for amida, match mode & 2P for janken, bulk flips & race for
  // coinflip, presets & histogram for randomnum, themes & favorites
  // for generators, categories & review lists for quizzes, score
  // graphs for personality, birth-augmented mode for compat, profiles
  // for luckycolor/animalfortune, diary & AND search for dreams,
  // compat table for bloodtype, my-sign pin & detail for zodiac,
  // tone stats & triple majority for magic8). Result-determining
  // logic (date seeds, name hashes, birth formulas) is unchanged;
  // new result fields consume the stream after the original ones.
  // Existing keys keep their format; additions use new
  // webos.newfun.* keys only.
  // 1.2 (2026-12-04, D19) WebUI-kit redesign
  fortune: "1.2",
  janken: "1.2",

  // B20 (2026-12-01): newmedia pack renovation — all 19 apps to 1.1.
  // 1.2 (2026-12-04, D20) WebUI-kit redesign
  beatmaker: "1.2",
  whitegen: "1.2",
  slideshow: "1.2",
  photoframe: "1.2",
  mirror: "1.2",
  nightlight: "1.2",
  flashlight: "1.2",
  magnifier: "1.2",
  teleprompter: "1.2",
};

export function appVersion(id: string): string {
  return APP_VERSIONS[id] ?? DEFAULT_APP_VERSION;
}

/** Numeric dotted-version compare: >0 if a>b, <0 if a<b, 0 if equal. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface DynamicAppDef {
  /** Pack module key used in /app-manifest.json (matches the pack's
   *  source file base name under src/apps/packs/). */
  pack: string;
  /** Named export inside the pack module. */
  exportName: string;
}

/**
 * Apps loaded through the version-aware dynamic loader instead of a
 * build-time lazy() import. The pack file for a given version comes
 * from the build manifest; the running build's own pack is the
 * fallback when no manifest has been fetched yet.
 */
export const DYNAMIC_APPS: Record<string, DynamicAppDef> = {
  github: { pack: "realapps", exportName: "GitHubApp" },
  wikipedia: { pack: "realapps", exportName: "WikipediaApp" },
  bluesky: { pack: "realapps", exportName: "BlueskyApp" },
  tiktok: { pack: "realapps", exportName: "TikTokApp" },
  instagram: { pack: "realapps", exportName: "InstagramApp" },
  youtube: { pack: "realapps", exportName: "YouTubeApp" },
  spotify: { pack: "realapps", exportName: "SpotifyApp" },
  twitch: { pack: "realapps", exportName: "TwitchApp" },
  googlemaps: { pack: "realapps", exportName: "MapsApp" },
  niconico: { pack: "realapps", exportName: "NiconicoApp" },
  yahoo: { pack: "realapps", exportName: "YahooApp" },
  amazon: { pack: "realapps", exportName: "AmazonApp" },
  x: { pack: "realapps", exportName: "XApp" },
  currency: { pack: "money", exportName: "CurrencyApp" },
};
