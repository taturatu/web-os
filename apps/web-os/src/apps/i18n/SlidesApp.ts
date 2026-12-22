// Dictionary (scope: SlidesApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "Markdownスライド": { "en": "Markdown Slides", "zh": "Markdown 幻灯片", "ar": "شرائح Markdown", "it": "Diapositive Markdown", "ru": "Слайды Markdown" },
 "編集": { "en": "Edit", "zh": "编辑", "ar": "تحرير", "it": "Modifica", "ru": "Редактировать" },
 "プレビュー": { "en": "Preview", "zh": "预览", "ar": "معاينة", "it": "Anteprima", "ru": "Предпросмотр" },
 "発表する": { "en": "Present", "zh": "演示", "ar": "عرض تقديمي", "it": "Presenta", "ru": "Презентация" },
 "一覧": { "en": "Overview", "zh": "总览", "ar": "نظرة عامة", "it": "Panoramica", "ru": "Обзор" },
 "編集に戻る": { "en": "Back to editing", "zh": "返回编辑", "ar": "عودة إلى التحرير", "it": "Torna alla modifica", "ru": "Назад к редактированию" },
 "明るいテーマ": { "en": "Light theme", "zh": "浅色主题", "ar": "السمة الفاتحة", "it": "Tema chiaro", "ru": "Светлая тема" },
 "暗いテーマ": { "en": "Dark theme", "zh": "深色主题", "ar": "السمة الداكنة", "it": "Tema scuro", "ru": "Тёмная тема" },
 "スライド {cur} / {total}": { "en": "Slide {cur} / {total}", "zh": "幻灯片 {cur} / {total}", "ar": "الشريحة {cur} / {total}", "it": "Diapositiva {cur} / {total}", "ru": "Слайд {cur} / {total}" },
 "--- の行でスライドを区切ります。見出し・リスト・強調・コード・画像に対応しています": { "en": "Separate slides with a --- line. Headings, lists, emphasis, code and images are supported", "zh": "用 --- 行分隔幻灯片。支持标题、列表、强调、代码和图片", "ar": "افصل الشرائح بسطر ---. تُدعم العناوين والقوائم والتأكيد والشيفرة والصور", "it": "Separa le diapositive con una riga ---. Sono supportati titoli, elenchi, enfasi, codice e immagini", "ru": "Разделяйте слайды строкой ---. Поддерживаются заголовки, списки, выделение, код и изображения" },
 "スライドを追加": { "en": "Add slide", "zh": "添加幻灯片", "ar": "إضافة شريحة", "it": "Aggiungi diapositiva", "ru": "Добавить слайд" },
 "新しいスライド": { "en": "New slide", "zh": "新幻灯片", "ar": "شريحة جديدة", "it": "Nuova diapositiva", "ru": "Новый слайд" },
 "ここに内容を書きます": { "en": "Write the content here", "zh": "在这里写内容", "ar": "اكتب المحتوى هنا", "it": "Scrivi qui il contenuto", "ru": "Напишите здесь содержимое" },
 "発表を終える (Esc)": { "en": "End presentation (Esc)", "zh": "结束演示 (Esc)", "ar": "إنهاء العرض (Esc)", "it": "Termina presentazione (Esc)", "ru": "Завершить показ (Esc)" },
 "前へ": { "en": "Previous", "zh": "上一页", "ar": "السابق", "it": "Indietro", "ru": "Назад" },
 "次へ": { "en": "Next", "zh": "下一页", "ar": "التالي", "it": "Avanti", "ru": "Вперёд" },
 "自動保存済み": { "en": "Auto-saved", "zh": "已自动保存", "ar": "تم الحفظ تلقائيًا", "it": "Salvato automaticamente", "ru": "Автосохранение выполнено" },
 "書式": { "en": "Format", "zh": "格式", "ar": "تنسيق", "it": "Formato", "ru": "Формат" },
 "見出し": { "en": "Heading", "zh": "标题", "ar": "عنوان", "it": "Titolo", "ru": "Заголовок" },
 "太字": { "en": "Bold", "zh": "粗体", "ar": "عريض", "it": "Grassetto", "ru": "Жирный" },
 "斜体": { "en": "Italic", "zh": "斜体", "ar": "مائل", "it": "Corsivo", "ru": "Курсив" },
 "リスト": { "en": "List", "zh": "列表", "ar": "قائمة", "it": "Elenco", "ru": "Список" },
 "引用": { "en": "Quote", "zh": "引用", "ar": "اقتباس", "it": "Citazione", "ru": "Цитата" },
 "コード": { "en": "Code", "zh": "代码", "ar": "شيفرة", "it": "Codice", "ru": "Код" },
 "スライド区切り": { "en": "Slide break", "zh": "幻灯片分隔", "ar": "فاصل شرائح", "it": "Interruzione diapositiva", "ru": "Разрыв слайда" },
 "スライド操作": { "en": "Slide actions", "zh": "幻灯片操作", "ar": "إجراءات الشريحة", "it": "Azioni diapositiva", "ru": "Действия со слайдом" },
 "複製": { "en": "Duplicate", "zh": "复制", "ar": "تكرار", "it": "Duplica", "ru": "Дублировать" },
 "削除": { "en": "Delete", "zh": "删除", "ar": "حذف", "it": "Elimina", "ru": "Удалить" },
 "前に移動": { "en": "Move earlier", "zh": "前移", "ar": "نقل للأمام", "it": "Sposta prima", "ru": "Переместить раньше" },
 "後ろに移動": { "en": "Move later", "zh": "后移", "ar": "نقل للخلف", "it": "Sposta dopo", "ru": "Переместить позже" },
 "現在のスライドを削除しますか？": { "en": "Delete the current slide?", "zh": "删除当前幻灯片？", "ar": "حذف الشريحة الحالية؟", "it": "Eliminare la diapositiva corrente?", "ru": "Удалить текущий слайд?" },
 "経過時間": { "en": "Elapsed time", "zh": "已用时间", "ar": "الوقت المنقضي", "it": "Tempo trascorso", "ru": "Прошедшее время" },
 "タイマーをリセット": { "en": "Reset timer", "zh": "重置计时器", "ar": "إعادة تعيين المؤقت", "it": "Azzera timer", "ru": "Сбросить таймер" },
 "ブランク (B)": { "en": "Blank (B)", "zh": "黑屏 (B)", "ar": "شاشة فارغة (B)", "it": "Schermo vuoto (B)", "ru": "Пустой экран (B)" },
 "ブランク表示中です。Bキーかクリックで戻ります": { "en": "Blank screen. Press B or click to return", "zh": "黑屏中。按 B 键或点击返回", "ar": "شاشة فارغة. اضغط B أو انقر للعودة", "it": "Schermo vuoto. Premi B o fai clic per tornare", "ru": "Пустой экран. Нажмите B или щёлкните, чтобы вернуться" },
 "ここにMarkdownを書きます": { "en": "Write Markdown here", "zh": "在这里写 Markdown", "ar": "اكتب Markdown هنا", "it": "Scrivi Markdown qui", "ru": "Пишите Markdown здесь" },
 "# はじめてのスライド\n\n--- の行で区切ると **スライド** になります。\n\n- 見出しとリスト\n- *強調* と `コード`\n\n---\n\n# 2枚目\n\n矢印キーやクリックで進めます。\n\n---\n\n# おわり\n\nおつかれさまでした！": {
  "en": "# Your first slide\n\nA --- line starts a new **slide**.\n\n- Headings and lists\n- *Emphasis* and `code`\n\n---\n\n# Slide 2\n\nUse the arrow keys or click to move on.\n\n---\n\n# The end\n\nThank you!",
  "zh": "# 第一张幻灯片\n\n用 --- 行分隔即可生成**幻灯片**。\n\n- 标题和列表\n- *强调*和`代码`\n\n---\n\n# 第2张\n\n用方向键或点击翻页。\n\n---\n\n# 结束\n\n谢谢！",
  "ar": "# الشريحة الأولى\n\nسطر --- يبدأ **شريحة** جديدة.\n\n- العناوين والقوائم\n- *التأكيد* و`الشيفرة`\n\n---\n\n# الشريحة 2\n\nاستخدم الأسهم أو انقر للمتابعة.\n\n---\n\n# النهاية\n\nشكرًا لك!",
  "it": "# La prima diapositiva\n\nUna riga --- inizia una nuova **diapositiva**.\n\n- Titoli ed elenchi\n- *Enfasi* e `codice`\n\n---\n\n# Diapositiva 2\n\nUsa le frecce o fai clic per avanzare.\n\n---\n\n# Fine\n\nGrazie!",
  "ru": "# Первый слайд\n\nСтрока --- начинает новый **слайд**.\n\n- Заголовки и списки\n- *Выделение* и `код`\n\n---\n\n# Слайд 2\n\nСтрелки или щелчок — для перехода.\n\n---\n\n# Конец\n\nСпасибо!"
 }
};

registerDict(dict);
export default dict;
