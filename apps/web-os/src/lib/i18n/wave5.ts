// Wave 5 shell dictionary: window pinning / opacity, workspace
// modes (environment presets) and VFS drag & drop. Registered as
// its own module (like the per-app dicts) so the auto-generated
// shell.ts stays untouched; missing languages fall back to the
// Japanese key, per the i18n core's design.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  "常に最前面": { en: "Always on top" },
  "常に最前面にする": { en: "Pin on top" },
  "最前面を解除": { en: "Unpin from top" },
  "不透明度": { en: "Opacity" },
  "ウィンドウメニュー": { en: "Window menu" },
  "モード": { en: "Mode" },
  "モードを切り替え": { en: "Switch mode" },
  "モードを編集": { en: "Edit modes" },
  "環境プリセット": { en: "Environment preset" },
  "モード：{name}": { en: "Mode: {name}" },
  "モードを適用（壁紙・テーマ・アプリ）": { en: "Apply mode (wallpaper, theme, apps)" },
  "モードパネルを開く": { en: "Open the mode panel" },
  "モードを選択すると、壁紙・テーマ・開くアプリの組が切り替わります": {
    en: "Picking a mode switches the wallpaper, theme and the set of apps that open.",
  },
  "適用中": { en: "Active" },
  "適用": { en: "Apply" },
  "新しいモード": { en: "New mode" },
  "このモードを削除": { en: "Delete this mode" },
  "既定に戻す": { en: "Reset to defaults" },
  "変更しない": { en: "Don't change" },
  "開くアプリ": { en: "Apps to open" },
  "アプリを検索": { en: "Search apps" },
  "アイコン（絵文字）": { en: "Icon (emoji)" },
  "モード名": { en: "Mode name" },
  "無題のモード": { en: "Untitled mode" },
  "ファイルをドロップして開けます": { en: "Drop a file here to open it" },
  "対応アプリのウィンドウへドラッグすると、そのアプリで開きます": {
    en: "Drag onto a compatible app's window to open it there",
  },
  "暗号化がロックされているためファイルを開けません": {
    en: "The file could not be opened because data encryption is locked",
  },
};

registerDict(dict);
export default dict;
