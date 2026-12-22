// Wave 6 dictionary: Linux lower bars toggle, system sfx + theme
// packs, clock-panel countdowns, Paint layers, unit-converter hub
// additions. Registered as its own module (like wave5) so the
// auto-generated dicts stay untouched; missing languages fall back
// to the Japanese key.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  "下部バー": { en: "Bottom bars" },
  "下部バーを表示": { en: "Show bottom bars" },
  "下部バーを隠す": { en: "Hide bottom bars" },
  "テーマ＆効果音パック": { en: "Theme & sound pack" },
  "今の壁紙・アクセント色・シェルテーマ・効果音のオン/オフを、1つのJSONファイルに書き出して共有できます。受け取ったパックを読み込むと、その見た目が再現されます。": {
    en: "Export the current wallpaper, accent colour, shell theme and sound-effect switch as one JSON file to share. Importing a pack recreates that look.",
  },
  "パックを書き出す（JSONダウンロード）": { en: "Export pack (download JSON)" },
  "パックをコピー": { en: "Copy pack" },
  "パックを読み込む": { en: "Import pack" },
  "パックのJSONを貼り付け": { en: "Paste pack JSON" },
  "貼り付けて読み込む": { en: "Import from paste" },
  "テーマパックを適用しました": { en: "Theme pack applied" },
  "テーマパックを読み込めませんでした（形式が違うようです）": {
    en: "Could not import the theme pack (unexpected format)",
  },
  "システム効果音": { en: "System sound effects" },
  "通知・ゴミ箱・ウィンドウ開閉などの音（Web Audio合成）": {
    en: "Sounds for notifications, trash, window open/close (Web Audio synth)",
  },
  "テスト再生": { en: "Test sound" },
  "カウントダウン": { en: "Countdowns" },
  "あと{days}日": { en: "{days} days left" },
  "今日が当日です": { en: "Today is the day" },
  "{days}日過ぎました": { en: "{days} days ago" },
  "カウントダウンを開く": { en: "Open Countdown" },
  "レイヤー": { en: "Layers" },
  "レイヤーを追加": { en: "Add layer" },
  "上のレイヤーと統合": { en: "Merge down" },
  "レイヤーを表示": { en: "Show layer" },
  "レイヤーを隠す": { en: "Hide layer" },
  "レイヤー{name}": { en: "Layer {name}" },
  "進数": { en: "Number base" },
  "色コード": { en: "Colour code" },
  "関連ツール": { en: "Related tools" },
  "進数変換を開く": { en: "Open base converter" },
  "カラーツールを開く": { en: "Open colour tools" },
  // Wave 6 shell: desktop context menu + icon sizes.
  "名前順に整列": { en: "Sort by name", zh: "按名称排序", ar: "فرز حسب الاسم", it: "Ordina per nome", ru: "Сортировать по имени" },
  "新規フォルダ": { en: "New folder", zh: "新建文件夹", ar: "مجلد جديد", it: "Nuova cartella", ru: "Новая папка" },
  "壁紙スタジオを開く": { en: "Open Wallpaper Studio", zh: "打开壁纸工作室", ar: "فتح استوديو الخلفية", it: "Apri Studio sfondi", ru: "Открыть студию обоев" },
  "新規メモ": { en: "New note", zh: "新建笔记", ar: "ملاحظة جديدة", it: "Nuova nota", ru: "Новая заметка" },
  "アイコンサイズ": { en: "Icon size", zh: "图标大小", ar: "حجم الأيقونات", it: "Dimensione icone", ru: "Размер значков" },
  "大": { en: "Large", zh: "大", ar: "كبير", it: "Grande", ru: "Крупные" },
  "中": { en: "Medium", zh: "中", ar: "متوسط", it: "Medio", ru: "Средние" },
  "小": { en: "Small", zh: "小", ar: "صغير", it: "Piccolo", ru: "Мелкие" },
  "ウィジェットを表示": { en: "Show widgets", zh: "显示小组件", ar: "إظهار الأدوات", it: "Mostra widget", ru: "Показывать виджеты" },
  "ディスプレイ設定を開く": { en: "Open display settings", zh: "打开显示设置", ar: "فتح إعدادات العرض", it: "Apri impostazioni schermo", ru: "Открыть настройки экрана" },
};

registerDict(dict);
export default dict;
