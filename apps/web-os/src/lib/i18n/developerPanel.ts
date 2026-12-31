// Developer panel dictionary (Settings → 開発者, 2026-12-29 redesign).
// Its own module like wave5–wave8 so the auto-generated dicts stay
// untouched; missing languages fall back to the Japanese key.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  // Settings page label (every theme, 2026-12-31)
  "開発者": { en: "Developer" },
  // Unlock card
  "ロック中": { en: "Locked" },
  "パスフレーズを入力して解錠すると、診断情報・詳細なエラー・フィードバック一覧など開発者向けの情報が表示されます。": {
    en: "Enter the passphrase to unlock diagnostics, detailed errors, the feedback inbox and other developer information.",
  },
  "パスフレーズ": { en: "Passphrase" },
  "パスワードを表示": { en: "Show password" },
  "パスワードを隠す": { en: "Hide password" },
  "確認中…": { en: "Checking…" },
  "診断情報": { en: "Diagnostics" },
  "詳細エラー": { en: "Detailed errors" },
  "フィードバック確認": { en: "Feedback inbox" },
  "パスフレーズは端末内で照合され、解錠状態はこの端末に記憶されます。": {
    en: "The passphrase is checked on this device, and the unlocked state is remembered on this device.",
  },

  // Dashboard / overview
  "有効": { en: "On" },
  "概要": { en: "Overview" },
  "開発者モードの表示切替": { en: "Switch developer mode views" },
  "有効になっている情報": { en: "What is shown" },
  "各アプリの動作状況や診断パネル": { en: "App status and diagnostics panels" },
  "ルート・回路ラベル、データソース名": { en: "Route / circuit labels and data-source names" },
  "普段は隠れている内部の名前を表示": { en: "Shows internal names that are normally hidden" },
  "失敗したときの生のエラーメッセージ": { en: "Raw error messages when something fails" },
  "フィードバックと評価": { en: "Feedback and ratings" },
  "届いた声の一覧（オーナー端末のみ）": { en: "Messages received (owner devices only)" },
  "開発者ツール": { en: "Developer tools" },
  "コンソールを開く": { en: "Open console" },
  "Chrome風の開発者コンソール（ログ確認・JavaScript実行）": {
    en: "Chrome-style developer console (logs and JavaScript)",
  },
  "端末情報": { en: "Device info" },
  "画面": { en: "Screen" },
  "拡大率": { en: "Scale" },
  "表示言語": { en: "Display language" },
  "タイムゾーン": { en: "Time zone" },
  "接続": { en: "Connection" },
  "オンライン": { en: "Online" },
  "オフライン": { en: "Offline" },
  "開発者モードを無効にすると、これらの詳細表示は元に戻ります。": {
    en: "Turning developer mode off restores the normal, plain display.",
  },

  // Feedback / ratings tabs
  "検索をクリア": { en: "Clear search" },
  "フィードバックを検索": { en: "Search feedback" },
  "評価を検索": { en: "Search ratings" },
  "再読み込み": { en: "Reload" },
  "すべてコピー": { en: "Copy all" },
  "コピー": { en: "Copy" },
  "コピーしました": { en: "Copied" },
  "表示中": { en: "Showing" },
  "件": { en: "items" },
  "このフィードバックをコピー": { en: "Copy this feedback" },
  "この評価をコピー": { en: "Copy this rating" },
  "本文なし": { en: "No text" },
  "続きを読む": { en: "Show more" },
  "折りたたむ": { en: "Show less" },
  "すべて": { en: "All" },
  "コメントなし": { en: "No comment" },
};

registerDict(dict);
