// Wave 10 dictionary: storage breakdown & selective clearing
// (Settings > ストレージ — lib/storageBreakdown.ts + SettingsApp).
// Registered as its own module (like wave5–wave9) so the auto-generated
// dicts stay untouched; missing languages fall back to the Japanese key.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  // Panel chrome
  "アプリ別・種類別の内訳": { en: "Breakdown by app and type" },
  "どのアプリ・種類がどれだけを使っているかを表示しています。ブラウザの仕組み上、自動でサイズを取得できないものは件数だけを表示し、必要なら「サイズを実測」で測れます。": {
    en: "Shows how much each app and storage type is using. Browsers do not report every size automatically, so some rows show only a count — use “Measure size” to scan them.",
  },
  "計測しています…": { en: "Measuring…" },
  "再計測": { en: "Refresh" },
  "サイズをまとめて実測": { en: "Measure all sizes" },
  "実測中…": { en: "Measuring…" },
  "サイズを実測": { en: "Measure size" },
  "サイズ取得不可": { en: "Size unavailable" },
  "件数取得不可": { en: "Count unavailable" },
  "実測": { en: "measured" },
  "概算（レコードを読んで計算）": { en: "approx. (computed by reading records)" },
  "{count}件": { en: "{count} items" },
  "このデータを消す": { en: "Delete this data" },
  "消す": { en: "Delete" },
  "IndexedDB（アプリのデータベース）": { en: "IndexedDB (app databases)" },
  "キャッシュ（Cache Storage）": { en: "Cache Storage" },
  "localStorage（アプリの設定・記録）": { en: "localStorage (app settings & records)" },
  "OPFS（端末内ファイル）": { en: "OPFS (on-device files)" },
  "消えないデータ（保護）": { en: "Protected data (cannot be deleted)" },
  "次のデータは消すとログイン・入口ゲート・設定・保管庫が壊れるため、ここからは消せません。": {
    en: "The data below is not deleted here because removing it would break sign-in, the entry gate, settings or the vault.",
  },
  "種類ごとにまとめて消す": { en: "Delete by type" },
  "キャッシュだけ消す": { en: "Delete cache only" },
  "localStorageのアプリデータを消す": { en: "Delete localStorage app data" },
  "IndexedDBのデータを消す": { en: "Delete IndexedDB data" },
  "OPFSを消す": { en: "Delete OPFS" },
  "この種類で消せるデータがありません": { en: "No deletable data of this type" },
  "この種類のデータはまだありません": { en: "No data of this type yet" },

  // Confirm dialog
  "「{name}」を消しますか？": { en: "Delete “{name}”?" },
  "「{name}」をまとめて消しますか？": { en: "Delete all “{name}”?" },
  "消えるもの": { en: "Will be deleted" },
  "消えないもの（残るもの）": { en: "Will be kept" },
  "このまま消す": { en: "Delete now" },
  "やめる": { en: "Cancel" },
  "閉じる": { en: "Close" },
  "元に戻せません。必要なデータは先に「アプリごとのデータ」などから書き出してください。": {
    en: "This cannot be undone. Export anything you need first (e.g. from App data).",
  },
  "他のアプリのデータ": { en: "Other apps' data" },
  "OSの設定・壁紙・パスワード・入口ゲート・Proトークン": {
    en: "OS settings, wallpaper, passwords, entry gate and Pro tokens",
  },
  "オフライン用のキャッシュ（アプリのコード・画面・メディア）": {
    en: "Offline caches (app code, screens, media)",
  },
  "オフラインAIのモデル（ダウンロードし直しになります）": {
    en: "Offline AI models (will need to be downloaded again)",
  },
  "保護された鍵（webos-keys-v1 / webos-importmap-v1）": {
    en: "Protected keys (webos-keys-v1 / webos-importmap-v1)",
  },
  "アプリの保存データ（localStorage・IndexedDB）": { en: "Saved app data (localStorage / IndexedDB)" },
  "localStorage のアプリデータ（メモ・履歴・記録など）": {
    en: "localStorage app data (notes, history, records…)",
  },
  "IndexedDB のデータベース（仮想ファイル・電子書籍・オフラインAIモデルなど）": {
    en: "IndexedDB databases (virtual files, e-books, offline AI models…)",
  },
  "OPFS のファイル": { en: "OPFS files" },
  "パスワード・ロック・入口ゲート・Proトークン・保管庫": {
    en: "Passwords, lock, entry gate, Pro tokens and the vault",
  },
  "キャッシュ": { en: "Cache" },
  "削除しました（{count}件）": { en: "Deleted ({count})" },
  "消せるデータがありませんでした": { en: "There was no data to delete" },
  "消せないデータがありました（アプリを開いたままの場合消せません）": {
    en: "Some data could not be deleted (close the app using it and try again)",
  },
  "削除するデータを確認しています…": { en: "Checking what to delete…" },

  // Collected notes
  "このブラウザは IndexedDB の一覧取得（indexedDB.databases）に対応していないため、データベース名の内訳は表示できません。": {
    en: "This browser cannot list IndexedDB databases (indexedDB.databases), so database names cannot be shown.",
  },
  "このブラウザは Cache Storage に対応していません。": { en: "This browser does not support Cache Storage." },
  "キャッシュの一覧を取得できませんでした。": { en: "Could not list the caches." },
  "localStorage の一覧を取得できませんでした。": { en: "Could not list localStorage." },
  "IndexedDB の一覧を取得できませんでした。": { en: "Could not list IndexedDB." },

  // Protected groups (localStorage)
  "端末の基盤データ（ゲート・ユーザー・鍵・Pro）": {
    en: "Device core data (gate, users, keys, Pro)",
  },
  "入口ゲートの解除トークン、ユーザー登録とパスワード、Pro・所有者トークン、復号鍵、言語/テーマの控えなど（webos.sys.*）。": {
    en: "Entry gate unlock token, user accounts and passwords, Pro/owner tokens, decryption keys, language/theme mirrors… (webos.sys.*).",
  },
  "消すとログイン・入口ゲート解除・アプリの読み込みができなくなります。": {
    en: "Deleting this would break sign-in, the entry gate and app loading.",
  },
  "OSの設定・壁紙": { en: "OS settings & wallpaper" },
  "テーマ・壁紙・言語・表示などのOS設定。": { en: "OS settings such as theme, wallpaper, language and display." },
  "消すとWeb OSの見た目や設定が初期化されます。": {
    en: "Deleting this would reset the look and settings of Web OS.",
  },
  "パスワード保管庫": { en: "Password vault" },
  "保管庫（Vault）に保存したパスワードや秘密の値。": { en: "Passwords and secrets saved in the Vault." },
  "大事な秘密のデータなので、この画面からは消せません。": {
    en: "Important secret data — it cannot be deleted from this screen.",
  },
  "ロック・ロックアウト設定": { en: "Lock / lockout settings" },
  "自動ロック・ロック解除方法・連続失敗時のロックアウトの記録。": {
    en: "Auto-lock, unlock method and lockout records after repeated failures.",
  },
  "消すとロックの仕組みが壊れます。": { en: "Deleting this would break the lock." },
  "Pro（Rx）関連": { en: "Pro (Rx) related" },
  "Pro機能のコード・視聴回数などの記録。": { en: "Pro codes and view-count records." },
  "消すとPro機能の状態が分からなくなります。": { en: "Deleting this would lose the Pro state." },
  "シェル・デスクトップ設定": { en: "Shell & desktop settings" },
  "デスク・ピン留め・モード・ショートカットなど、OSの操作設定。": {
    en: "Desks, pins, modes, shortcuts and other OS operation settings.",
  },
  "消すとデスクトップの配置や設定が初期化されます。": {
    en: "Deleting this would reset the desktop layout and settings.",
  },
  "他のユーザーのデータ": { en: "Other users' data" },
  "別のユーザーの localStorage データです。": { en: "localStorage data of another user." },
  "別のユーザーのデータはこの画面からは消せません。": {
    en: "Another user's data cannot be deleted from this screen.",
  },
  "旧形式のバックアップ": { en: "Legacy backup" },
  "ユーザー機能導入前の旧形式のキーです（予備として残しています）。": {
    en: "Pre-multi-user legacy keys (kept as a backup).",
  },
  "移行前のデータの控えなので残しています。": { en: "Kept as a copy of the pre-migration data." },

  // localStorage group descriptions
  "localStorage に保存されたアプリのデータです。": { en: "App data saved in localStorage." },
  "対応するアプリ名が見つからない localStorage データです。": {
    en: "localStorage data whose app name could not be matched.",
  },
  "匿名の利用アクティビティ記録": { en: "Anonymous usage activity record" },
  "音声メモ・読み上げ": { en: "Voice memos & read-aloud" },

  // IndexedDB
  "仮想ファイル（ファイルマネージャー・ゴミ箱・ZIP・ブラウザの保存）": {
    en: "Virtual files (file manager, trash, ZIP, browser saves)",
  },
  "仮想ファイル・ゴミ箱・ファイルの履歴。ブラウザのダウンロード保存先にも使われます（ユーザーごとに1つ）。": {
    en: "Virtual files, trash and file versions. Also used as the browser download save area (one per user).",
  },
  "オフラインAIのモデル": { en: "Offline AI model" },
  "オフラインAIアプリがダウンロードしたモデル。消しても次回使うときに再ダウンロードできます。": {
    en: "The model downloaded by the offline AI app. It will be downloaded again the next time you use it.",
  },
  "TikTokのオフライン保存動画": { en: "TikTok offline videos" },
  "TikTokアプリでオフライン再生用に保存した動画。": { en: "Videos saved in the TikTok app for offline playback." },
  "電子書籍リーダーの本": { en: "E-book reader books" },
  "電子書籍リーダー（ebook）に取り込んだ本のデータ。": { en: "Books imported into the e-book reader." },
  "復元ポイント": { en: "Restore points" },
  "バックアップ・復元で作成した復元ポイント。": { en: "Restore points created by Backup & Restore." },
  "ファイルマネージャーの保存先の記憶": { en: "File manager save-folder memory" },
  "ローカルフォルダ（実フォルダ）の接続情報の記憶。消すと選び直しになります。": {
    en: "Remembers the local (real) folder connection. Deleting it means picking the folder again.",
  },
  "Linux・Android 環境のスナップショット": { en: "Linux / Android environment snapshots" },
  "Linux / Android エミュレータの保存状態。": { en: "Saved state of the Linux / Android emulator." },
  "名前の分からないデータベース": { en: "Unknown database" },
  "対応するアプリ名が見つからない IndexedDB です。": {
    en: "An IndexedDB database whose app name could not be matched.",
  },

  // Cache Storage
  "Web OS 本体（オフライン用キャッシュ）": { en: "Web OS core (offline cache)" },
  "アプリのコード・画面などのオフライン用キャッシュ。消しても次回オンライン時に再取得されます。": {
    en: "Offline cache of app code and screens. Removed entries are fetched again when you are online.",
  },
  "メディアキャッシュ": { en: "Media cache" },
  "共有メディアなどのキャッシュ（最大64MB）。": { en: "Cache for shared media and similar (up to 64 MB)." },
  "オフラインAIのモデル（キャッシュ）": { en: "Offline AI model (cache)" },
  "オフラインAIのモデルファイル（再ダウンロード可能）。": {
    en: "Model files for the offline AI (can be downloaded again).",
  },
  "暗号化されたアプリの復号鍵": { en: "Decryption keys for encrypted apps" },
  "暗号化されたアプリを復号する鍵を保管するキャッシュ。": {
    en: "The cache that holds the keys that decrypt the encrypted apps.",
  },
  "消すと暗号化されたアプリが開けなくなります。": { en: "Deleting this stops encrypted apps from opening." },
  "Service Worker の内部状態（import map）": { en: "Service Worker internal state (import map)" },
  "Service Worker が使う import map の修復状態。": { en: "Import-map repair state used by the Service Worker." },
  "消すとオフライン起動や更新のしくみが壊れることがあります。": {
    en: "Deleting this can break offline startup and updates.",
  },
  "その他のキャッシュ": { en: "Other cache" },
  "名前の分からないキャッシュです（Web OS 以外の機能が作った可能性があります）。": {
    en: "A cache with an unknown name (possibly created by something other than Web OS).",
  },
  // OPFS
  "OPFS（Origin Private File System）に保存されたファイル。": {
    en: "A file saved in OPFS (Origin Private File System).",
  },
  "OPFS には保存されているデータがありません。": { en: "No data is stored in OPFS." },
};

registerDict(dict);
