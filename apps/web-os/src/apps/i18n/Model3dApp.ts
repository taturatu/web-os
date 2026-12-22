// Dictionary (scope: Model3dApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "3Dモデル＆アバター遊び場": {
  "en": "3D Model & Avatar Playground",
  "zh": "3D 模型与虚拟形象游乐场",
  "ar": "ملعب النماذج ثلاثية الأبعاد والأفاتار",
  "it": "Area giochi modelli 3D e avatar",
  "ru": "Площадка 3D-моделей и аватаров"
 },
 "モデルを開く": {
  "en": "Open model",
  "zh": "打开模型",
  "ar": "افتح نموذجًا",
  "it": "Apri modello",
  "ru": "Открыть модель"
 },
 "GLB / glTF ファイルを読み込んで three.js で表示します。ファイルをこの画面にドラッグ＆ドロップしても開けます。": {
  "en": "Load a GLB / glTF file and view it with three.js. You can also drag & drop a file onto this window.",
  "zh": "加载 GLB / glTF 文件并用 three.js 显示。也可以将文件拖放到此窗口打开。",
  "ar": "حمّل ملف GLB / glTF واعرضه باستخدام three.js. يمكنك أيضًا سحب ملف وإفلاته على هذه النافذة.",
  "it": "Carica un file GLB / glTF e visualizzalo con three.js. Puoi anche trascinare un file su questa finestra.",
  "ru": "Загрузите файл GLB / glTF и просматривайте его с помощью three.js. Файл можно также перетащить в это окно."
 },
 "VRM 形式は対応ライブラリ（@pixiv/three-vrm）が未導入のため対象外です。": {
  "en": "VRM files are not supported because the @pixiv/three-vrm library is not installed.",
  "zh": "由于尚未安装 @pixiv/three-vrm 库，因此不支持 VRM 格式。",
  "ar": "تنسيق VRM غير مدعوم لأن مكتبة @pixiv/three-vrm غير مثبتة.",
  "it": "I file VRM non sono supportati perché la libreria @pixiv/three-vrm non è installata.",
  "ru": "Файлы VRM не поддерживаются, так как библиотека @pixiv/three-vrm не установлена."
 },
 "モデルが読み込まれていません": {
  "en": "No model loaded",
  "zh": "尚未加载模型",
  "ar": "لم يتم تحميل أي نموذج",
  "it": "Nessun modello caricato",
  "ru": "Модель не загружена"
 },
 "読み込み中…": {
  "en": "Loading…",
  "zh": "加载中…",
  "ar": "جارٍ التحميل…",
  "it": "Caricamento…",
  "ru": "Загрузка…"
 },
 "読み込みに失敗しました：{error}": {
  "en": "Failed to load: {error}",
  "zh": "加载失败：{error}",
  "ar": "فشل التحميل: {error}",
  "it": "Caricamento non riuscito: {error}",
  "ru": "Не удалось загрузить: {error}"
 },
 "表示設定": {
  "en": "View settings",
  "zh": "显示设置",
  "ar": "إعدادات العرض",
  "it": "Impostazioni di visualizzazione",
  "ru": "Настройки отображения"
 },
 "自動回転": {
  "en": "Auto-rotate",
  "zh": "自动旋转",
  "ar": "تدوير تلقائي",
  "it": "Rotazione automatica",
  "ru": "Автовращение"
 },
 "ワイヤーフレーム": {
  "en": "Wireframe",
  "zh": "线框",
  "ar": "إطار سلكي",
  "it": "Wireframe",
  "ru": "Каркас"
 },
 "背景色": {
  "en": "Background color",
  "zh": "背景颜色",
  "ar": "لون الخلفية",
  "it": "Colore di sfondo",
  "ru": "Цвет фона"
 },
 "環境光の強さ": {
  "en": "Ambient light intensity",
  "zh": "环境光强度",
  "ar": "شدة الإضاءة المحيطة",
  "it": "Intensità luce ambientale",
  "ru": "Интенсивность рассеянного света"
 },
 "平行光の強さ": {
  "en": "Directional light intensity",
  "zh": "平行光强度",
  "ar": "شدة الإضاءة الاتجاهية",
  "it": "Intensità luce direzionale",
  "ru": "Интенсивность направленного света"
 },
 "カメラをリセット": {
  "en": "Reset camera",
  "zh": "重置相机",
  "ar": "إعادة ضبط الكاميرا",
  "it": "Reimposta camera",
  "ru": "Сбросить камеру"
 },
 "スクリーンショットを保存": {
  "en": "Save screenshot",
  "zh": "保存截图",
  "ar": "حفظ لقطة شاشة",
  "it": "Salva screenshot",
  "ru": "Сохранить снимок экрана"
 },
 "モデル情報": {
  "en": "Model info",
  "zh": "模型信息",
  "ar": "معلومات النموذج",
  "it": "Info modello",
  "ru": "Информация о модели"
 },
 "ファイル名": {
  "en": "File name",
  "zh": "文件名",
  "ar": "اسم الملف",
  "it": "Nome file",
  "ru": "Имя файла"
 },
 "頂点数": {
  "en": "Vertices",
  "zh": "顶点数",
  "ar": "الرؤوس",
  "it": "Vertici",
  "ru": "Вершины"
 },
 "三角形数": {
  "en": "Triangles",
  "zh": "三角形数",
  "ar": "المثلثات",
  "it": "Triangoli",
  "ru": "Треугольники"
 },
 "メッシュ数": {
  "en": "Meshes",
  "zh": "网格数",
  "ar": "الشبكات",
  "it": "Mesh",
  "ru": "Меши"
 },
 "アニメーション数": {
  "en": "Animations",
  "zh": "动画数",
  "ar": "الحركات",
  "it": "Animazioni",
  "ru": "Анимации"
 },
 "アニメーション": {
  "en": "Animations",
  "zh": "动画",
  "ar": "الحركات",
  "it": "Animazioni",
  "ru": "Анимации"
 },
 "アニメーションはありません": {
  "en": "This model has no animations.",
  "zh": "此模型没有动画。",
  "ar": "لا يحتوي هذا النموذج على حركات.",
  "it": "Questo modello non ha animazioni.",
  "ru": "У этой модели нет анимаций."
 },
 "再生": {
  "en": "Play",
  "zh": "播放",
  "ar": "تشغيل",
  "it": "Riproduci",
  "ru": "Играть"
 },
 "停止": {
  "en": "Stop",
  "zh": "停止",
  "ar": "إيقاف",
  "it": "Ferma",
  "ru": "Стоп"
 },
 "すべて停止": {
  "en": "Stop all",
  "zh": "全部停止",
  "ar": "إيقاف الكل",
  "it": "Ferma tutto",
  "ru": "Остановить всё"
 },
 "再生中": {
  "en": "Playing",
  "zh": "播放中",
  "ar": "قيد التشغيل",
  "it": "In riproduzione",
  "ru": "Воспроизводится"
 },
 "{seconds} 秒": {
  "en": "{seconds} s",
  "zh": "{seconds} 秒",
  "ar": "{seconds} ث",
  "it": "{seconds} s",
  "ru": "{seconds} с"
 },
 "床グリッド": {
  "en": "Floor grid",
  "zh": "地面网格",
  "ar": "شبكة الأرضية",
  "it": "Griglia del pavimento",
  "ru": "Сетка пола"
 },
 "カメラの画角（FOV）": {
  "en": "Camera field of view (FOV)",
  "zh": "相机视场角（FOV）",
  "ar": "مجال رؤية الكاميرا (FOV)",
  "it": "Campo visivo camera (FOV)",
  "ru": "Угол обзора камеры (FOV)"
 },
 "再生速度": {
  "en": "Playback speed",
  "zh": "播放速度",
  "ar": "سرعة التشغيل",
  "it": "Velocità di riproduzione",
  "ru": "Скорость воспроизведения"
 },
 "一時停止": {
  "en": "Pause",
  "zh": "暂停",
  "ar": "إيقاف مؤقت",
  "it": "Pausa",
  "ru": "Пауза"
 },
 "再開": {
  "en": "Resume",
  "zh": "继续",
  "ar": "استئناف",
  "it": "Riprendi",
  "ru": "Продолжить"
 },
 "一時停止中": {
  "en": "Paused",
  "zh": "已暂停",
  "ar": "متوقف مؤقتًا",
  "it": "In pausa",
  "ru": "На паузе"
 },
 "サイズ（幅×高さ×奥行き）": {
  "en": "Size (W × H × D)",
  "zh": "尺寸（宽×高×深）",
  "ar": "الحجم (العرض × الارتفاع × العمق)",
  "it": "Dimensioni (L × A × P)",
  "ru": "Размер (Ш × В × Г)"
 }
};

registerDict(dict);
export default dict;
