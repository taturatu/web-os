// Dictionary (scope: WhiteboardApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "無限ホワイトボード": { "en": "Infinite Whiteboard", "zh": "无限白板", "ar": "سبورة لا نهائية", "it": "Lavagna infinita", "ru": "Бесконечная доска" },
 "ペン": { "en": "Pen", "zh": "画笔", "ar": "قلم", "it": "Penna", "ru": "Карандаш" },
 "直線": { "en": "Line", "zh": "直线", "ar": "خط", "it": "Linea", "ru": "Линия" },
 "四角形": { "en": "Rectangle", "zh": "矩形", "ar": "مستطيل", "it": "Rettangolo", "ru": "Прямоугольник" },
 "円": { "en": "Ellipse", "zh": "椭圆", "ar": "بيضاوي", "it": "Ellisse", "ru": "Эллипс" },
 "テキスト": { "en": "Text", "zh": "文本", "ar": "نص", "it": "Testo", "ru": "Текст" },
 "消しゴム": { "en": "Eraser", "zh": "橡皮擦", "ar": "ممحاة", "it": "Gomma", "ru": "Ластик" },
 "移動（パン）": { "en": "Pan", "zh": "平移", "ar": "تحريك", "it": "Sposta", "ru": "Панорама" },
 "色": { "en": "Color", "zh": "颜色", "ar": "اللون", "it": "Colore", "ru": "Цвет" },
 "太さ": { "en": "Width", "zh": "粗细", "ar": "السُمك", "it": "Spessore", "ru": "Толщина" },
 "元に戻す": { "en": "Undo", "zh": "撤销", "ar": "تراجع", "it": "Annulla", "ru": "Отменить" },
 "やり直す": { "en": "Redo", "zh": "重做", "ar": "إعادة", "it": "Ripeti", "ru": "Повторить" },
 "すべて消す": { "en": "Clear all", "zh": "全部清除", "ar": "مسح الكل", "it": "Cancella tutto", "ru": "Очистить всё" },
 "PNGで書き出す": { "en": "Export PNG", "zh": "导出 PNG", "ar": "تصدير PNG", "it": "Esporta PNG", "ru": "Экспорт PNG" },
 "表示をリセット": { "en": "Reset view", "zh": "重置视图", "ar": "إعادة تعيين العرض", "it": "Reimposta vista", "ru": "Сбросить вид" },
 "本当にすべて消しますか？": { "en": "Really clear everything?", "zh": "确定要全部清除吗？", "ar": "هل تريد مسح كل شيء حقًا؟", "it": "Cancellare davvero tutto?", "ru": "Действительно всё очистить?" },
 "テキストを入力してください": { "en": "Enter text", "zh": "请输入文本", "ar": "أدخل النص", "it": "Inserisci il testo", "ru": "Введите текст" },
 "ドラッグでパンを、ホイールでズームできます。スペースを押しながらでもパンをできます": { "en": "Drag with the pan tool (or hold Space) to pan, use the wheel to zoom", "zh": "使用平移工具拖动（或按住空格）可平移，滚轮可缩放", "ar": "اسحب بأداة التحريك (أو اضغط مسافة) للتحريك، واستخدم العجلة للتكبير", "it": "Trascina con lo strumento Sposta (o tieni premuta la Barra spaziatrice) per spostarti, usa la rotellina per lo zoom", "ru": "Перетаскивайте инструментом панорамы (или удерживая пробел), колесо — масштаб" },
 "要素数: {n}": { "en": "Elements: {n}", "zh": "元素数：{n}", "ar": "العناصر: {n}", "it": "Elementi: {n}", "ru": "Элементов: {n}" },
 "倍率: {pct}%": { "en": "Zoom: {pct}%", "zh": "缩放：{pct}%", "ar": "التكبير: {pct}%", "it": "Zoom: {pct}%", "ru": "Масштаб: {pct}%" },
 "PNGを書き出しました": { "en": "Exported the PNG", "zh": "已导出 PNG", "ar": "تم تصدير PNG", "it": "PNG esportato", "ru": "PNG экспортирован" },
 "キャンバスは空です": { "en": "The canvas is empty", "zh": "画布是空的", "ar": "اللوحة فارغة", "it": "La lavagna è vuota", "ru": "Доска пуста" },
 "自動保存済み": { "en": "Auto-saved", "zh": "已自动保存", "ar": "تم الحفظ تلقائيًا", "it": "Salvato automaticamente", "ru": "Автосохранение выполнено" },
 "矢印": { "en": "Arrow", "zh": "箭头", "ar": "سهم", "it": "Freccia", "ru": "Стрелка" },
 "格子": { "en": "Grid", "zh": "网格", "ar": "الشبكة", "it": "Griglia", "ru": "Сетка" },
 "ドット": { "en": "Dots", "zh": "点", "ar": "نقاط", "it": "Punti", "ru": "Точки" },
 "線": { "en": "Lines", "zh": "线条", "ar": "خطوط", "it": "Linee", "ru": "Линии" },
 "なし": { "en": "None", "zh": "无", "ar": "لا شيء", "it": "Nessuna", "ru": "Нет" },
 "ズームイン": { "en": "Zoom in", "zh": "放大", "ar": "تكبير", "it": "Ingrandisci", "ru": "Увеличить" },
 "ズームアウト": { "en": "Zoom out", "zh": "缩小", "ar": "تصغير", "it": "Riduci", "ru": "Уменьшить" },
 "全体を表示": { "en": "Fit to content", "zh": "显示全部", "ar": "ملاءمة المحتوى", "it": "Adatta al contenuto", "ru": "Показать всё" }
};

registerDict(dict);
export default dict;
