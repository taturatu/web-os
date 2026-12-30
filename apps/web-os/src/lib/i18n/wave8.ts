// Wave 8 dictionary: sharing & file integration strings —
// Dev Studio .wosapp export / share URLs, file association
// (open-with), desktop drag & drop saving, and the OS share sheet.
// Plus the shell / session UX strings: quick start (3-second
// try-out), workspace session restore, and the Spotlight command
// palette. Registered as its own module (like wave5–wave7) so the
// auto-generated dicts stay untouched; missing languages fall
// back to the Japanese key.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  // Dev Studio sharing (.wosapp / share URL)
  ".wosappで書き出し": { en: "Export as .wosapp" },
  "共有URL": { en: "Share URL" },
  "共有URLをコピーしました": { en: "Share URL copied" },
  "このアプリは大きすぎて共有URLに載せられません。ファイル書き出し（.wosapp）を使ってください": {
    en: "This app is too large for a share URL. Use the .wosapp file export instead.",
  },
  "共有URLの作成に失敗しました": { en: "Could not create a share URL" },
  "共有されたアプリ「{name}」を取り込みますか？": {
    en: "Import the shared app “{name}”?",
  },
  "取り込む": { en: "Import" },
  "やめる": { en: "Cancel" },
  "共有アプリを取り込みました": { en: "Shared app imported" },
  "共有データの形式が正しくありません": { en: "The shared data is not in a valid format" },
  "アプリファイルの形式が正しくありません": { en: "The app file is not in a valid format" },
  "アプリファイルが大きすぎます": { en: "The app file is too large" },
  // Open-with (file association)
  "開く": { en: "Open" },
  "対応するアプリがありません": { en: "No app can open this file" },
  "対応アプリで開く": { en: "Open in the matching app" },
  // Desktop drag & drop
  "デスクトップ": { en: "Desktop" },
  "{count}件をデスクトップに保存しました": { en: "Saved {count} file(s) to the desktop folder" },
  "デスクトップへの保存に失敗しました: {msg}": { en: "Could not save to the desktop folder: {msg}" },
  "ファイルをドロップしてデスクトップに保存": { en: "Drop files to save them to the desktop folder" },
  // Share sheet
  "共有": { en: "Share" },
  "共有する": { en: "Share" },
  "メモ帳に送る": { en: "Send to Notepad" },
  "ファイルとして保存": { en: "Save as a file" },
  "クリップボードにコピー": { en: "Copy to clipboard" },
  "他のアプリで共有": { en: "Share via another app" },
  "メモ帳に送りました": { en: "Sent to Notepad" },
  "ファイルとして保存しました": { en: "Saved as a file" },
  "コピーしました": { en: "Copied" },
  "コピーに失敗しました": { en: "Copy failed" },
  "保存に失敗しました: {msg}": { en: "Save failed: {msg}" },
  "共有先がありません": { en: "No share targets available" },
  "共有がキャンセルされました": { en: "Sharing was cancelled" },
  // Quick start (SetupWizard)
  "すぐ試す（クイックスタート）": { en: "Try it now (quick start)" },
  "パスワードなし・既定の設定のまますぐデスクトップへ進みます。言語やテーマ、パスワードはあとから「設定」でいつでも変更・追加できます。": {
    en: "Go straight to the desktop with the default settings and no password. You can change the language and theme, and add a password, later in Settings.",
  },
  "クイックスタートで開始しました。パスワードは未設定です。「設定」アプリからいつでも追加できます。": {
    en: "Started with quick start. No password is set yet — you can add one any time in the Settings app.",
  },
  // Slim first-run flow (SetupWizard, 2026-12-30): 言語 → なまえ → できあがり → (optional detail)
  "なまえ": { en: "Name" },
  "できあがり": { en: "Ready" },
  "こだわり設定": { en: "Custom setup" },
  "アプリもゲームも、ブラウザも Linux も、ぜんぶこの中で動くんだ。設定はほんの少しだけ — すぐにデスクトップへ行けるよ。": {
    en: "Apps, games, a browser and even Linux — it all runs in here. Setup takes just a moment — you'll be at the desktop right away.",
  },
  "言語を選ぶと、すぐ次のステップへ進むよ": { en: "Pick a language and you go straight to the next step" },
  "空欄のまま「次へ」でも大丈夫。あとから「設定」で変えられるよ。": {
    en: "You can leave it blank and press Next. You can change it later in Settings.",
  },
  "すぐ使い始める（おすすめ）": { en: "Start now (recommended)" },
  "見た目やパスワードもこだわって設定する": { en: "Customize the look and password too" },
  "表示と時計・検索エンジン・アカウント・保存先は、あとから「設定」やブラウザの設定から変えられるよ。": {
    en: "Display & clock, search engine, account and save folder can be changed later in Settings or the browser's settings.",
  },
  "ここまでで使い始める": { en: "Start with these settings" },
  // Workspace session restore (Settings / Desktop)
  "ワークスペースの復元": { en: "Restore workspace" },
  "再読み込み後に開いていたウィンドウを復元する": { en: "Restore open windows after a reload" },
  "オンにすると、開いているアプリとウィンドウの位置・大きさが保存され、次にデスクトップを開いたときに復元されます。ゲストモードでは保存も復元もされません。": {
    en: "When on, your open apps and their window positions and sizes are saved and restored the next time the desktop opens. Nothing is saved or restored in guest mode.",
  },
  "保存済みのウィンドウ配置を消去": { en: "Erase the saved window layout" },
  "保存済みのウィンドウ配置を消去しました": { en: "Saved window layout erased" },
  // Spotlight command palette
  "タイマー": { en: "Timer" },
  "コマンドモード：theme / timer / lock / translate / open": {
    en: "Command mode: theme / timer / lock / translate / open",
  },
  "コマンド": { en: "Command" },
  "テーマを「{name}」に切り替える": { en: "Switch the theme to \"{name}\"" },
  "テーマ一覧を表示": { en: "Show the theme list" },
  "画面をロックする": { en: "Lock the screen" },
  "{min}分のタイマーを開始": { en: "Start a {min}-minute timer" },
  "タイマーが終了しました": { en: "Your timer finished" },
  "{min}分のタイマーを開始しました。終了すると通知でお知らせします。": {
    en: "Started a {min}-minute timer. You will get a notification when it finishes.",
  },
  "使い方：> timer 5 のように分を指定してください": {
    en: "Usage: give the minutes, like \"> timer 5\"",
  },
  "「{text}」を翻訳する": { en: "Translate \"{text}\"" },
  "使い方：> translate のあとに翻訳したい文を入力してください": {
    en: "Usage: type the text to translate after \"> translate\"",
  },
  "{url} をブラウザで開く": { en: "Open {url} in the browser" },
  "使い方：> open のあとに URL を入力してください": {
    en: "Usage: type a URL after \"> open\"",
  },
};

registerDict(dict);
