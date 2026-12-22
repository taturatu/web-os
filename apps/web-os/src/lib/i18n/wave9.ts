// Wave 9 dictionary: local-folder expansion (mounted real folder
// shared across apps via lib/localFs), startup apps
// (lib/startupApps + Settings panel + Desktop boot), and the
// desktop trash-can / free-placement strings (Desktop). Registered
// as its own module (like wave5–wave8) so the auto-generated
// dicts stay untouched; missing languages fall back to the
// Japanese key.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  // Local folder (shared mounted folder)
  "ローカルフォルダ": { en: "Local folder" },
  "このブラウザは File System Access API に未対応のため、ローカルフォルダは使えません": {
    en: "This browser does not support the File System Access API, so local folders are unavailable",
  },
  "フォルダがまだ選ばれていません。「フォルダを選ぶ」から実フォルダを選んでください": {
    en: "No folder has been chosen yet. Pick a real folder with “Choose a folder”.",
  },
  "フォルダを選ぶ": { en: "Choose a folder" },
  "権限を確認して開く": { en: "Grant permission and open" },
  "ローカルフォルダ「{name}」": { en: "Local folder “{name}”" },
  "ローカルフォルダの権限が許可されませんでした": {
    en: "Permission for the local folder was not granted",
  },
  "ローカルフォルダを読み込めませんでした: {msg}": {
    en: "Could not read the local folder: {msg}",
  },
  "ローカルファイルを開けませんでした": { en: "Could not open the local file" },
  "ローカルファイルの読み取りに失敗しました: {msg}": {
    en: "Could not read the local file: {msg}",
  },
  "実ファイルへ保存": { en: "Save to the real file" },
  "実ファイルへ保存しました": { en: "Saved to the real file" },
  "実ファイルへの保存に失敗しました: {msg}": {
    en: "Could not save to the real file: {msg}",
  },
  "ローカルフォルダから開きました: {name}": {
    en: "Opened from the local folder: {name}",
  },
  "LinuxのDownloadsへ送る": { en: "Send to Linux Downloads" },
  "「{name}」をLinuxのDownloadsへ送ります": {
    en: "Sending “{name}” to the Linux Downloads folder",
  },
  "ファイルが大きすぎてLinuxへ送れません（上限32MB）": {
    en: "The file is too large to send to Linux (32 MB limit)",
  },
  // Startup apps
  "スタートアップ": { en: "Startup" },
  "デスクトップ表示時に自動で開くアプリ": {
    en: "Apps that open automatically when the desktop appears",
  },
  "オンにしたアプリは、ログイン後（ロック解除後）のデスクトップ表示時に少しずつ自動で開きます。ワークスペースの復元で開いたアプリや、リンクで指定されたアプリとは重複して開きません。ゲストモードでは保存も起動もされません。": {
    en: "Enabled apps open one by one shortly after the desktop appears (after sign-in / unlock). They never duplicate windows opened by workspace restore or by a link. In guest mode nothing is saved or launched.",
  },
  "ゲストモードではスタートアップは使えません": {
    en: "Startup apps are not available in guest mode",
  },
  // Desktop trash can + free placement / multi-selection
  "ゴミ箱": { en: "Trash" },
  "ゴミ箱を空にする": { en: "Empty Trash" },
  "ゴミ箱を空にしますか？": { en: "Empty the trash?" },
  "ゴミ箱の中身はすべて完全に削除され、元に戻せません。": {
    en: "Everything in the trash will be permanently deleted and cannot be restored.",
  },
  "空にする": { en: "Empty" },
  "キャンセル": { en: "Cancel" },
  "ゴミ箱を空にしました": { en: "Trash emptied" },
  "ゴミ箱を空にできませんでした: {msg}": { en: "Could not empty the trash: {msg}" },
  "ゴミ箱へ移動": { en: "Move to Trash" },
  "{count}件をゴミ箱へ移動しました": { en: "Moved {count} item(s) to the trash" },
  "ゴミ箱への移動に失敗しました: {msg}": { en: "Could not move to the trash: {msg}" },
  "データ暗号化がロックされているため、この操作はできません": {
    en: "This action is unavailable while data encryption is locked",
  },
  "自動整列": { en: "Auto-arrange icons" },
  "開く": { en: "Open" },
};

registerDict(dict);
