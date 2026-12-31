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

  // Owner certificate activation (shared OwnerActivation card, 2026-12-31)
  "所有者証（Pro・集計の解錠）": { en: "Owner certificate (Pro / analytics unlock)" },
  "所有者証（Pro）は取得済みです": { en: "Owner certificate (Pro) is active on this device" },
  "取得済み": { en: "Active" },
  "未取得": { en: "Not activated" },
  "所有者証が有効です。フィードバック・評価・訪問集計などのオーナー専用画面を表示できます。": {
    en: "The owner certificate is active. Owner-only views such as feedback, ratings and visit analytics can be shown.",
  },
  "有効期限": { en: "Valid until" },
  "有効化しています…": { en: "Activating…" },
  "所有者として有効化（Pro・集計を解錠）": {
    en: "Activate as owner (Pro + unlock analytics)",
  },
  "所有者としての有効化に失敗しました（通信環境をご確認ください）": {
    en: "Activating as owner failed (please check your connection)",
  },
  "開発者モードが有効でも、オーナー専用のフィードバック・評価・訪問集計は、この端末に所有者証（Pro）がないと表示されません。": {
    en: "Even with developer mode on, owner-only feedback, ratings and visit analytics stay locked until this device holds the owner certificate (Pro).",
  },
  "有効化には Tachan5（クラウドアカウント）でのログインが必要です。設定 → アカウント で Tachan5 としてログインしてください。": {
    en: "Activation needs the Tachan5 cloud account. Sign in as Tachan5 in Settings → Account.",
  },
  "現在は「{accountId}」でログイン中です。設定 → アカウント で Tachan5 にログインし直すと有効化できます。": {
    en: "You are signed in as \"{accountId}\". Sign in as Tachan5 in Settings → Account to activate.",
  },
  "設定 → アカウント を開く": { en: "Open Settings → Account" },
  "この端末は Scratch タスクの Pro が有効ですが、所有者証（kind: o）ではありません。": {
    en: "This device has a Scratch-task Pro, not the owner certificate (kind: o).",
  },
};

registerDict(dict);
