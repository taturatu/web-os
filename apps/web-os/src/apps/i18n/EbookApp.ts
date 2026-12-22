// Dictionary (scope: EbookApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "電子書籍・漫画リーダー": {
  "en": "E-book & Comic Reader",
  "zh": "电子书与漫画阅读器",
  "ar": "قارئ الكتب الإلكترونية والمانغا",
  "it": "Lettore di e-book e fumetti",
  "ru": "Читалка электронных книг и комиксов"
 },
 "本を追加": {
  "en": "Add a book",
  "zh": "添加书籍",
  "ar": "أضف كتابًا",
  "it": "Aggiungi un libro",
  "ru": "Добавить книгу"
 },
 "本棚は空です。EPUB / CBZ / ZIP（画像入り）ファイルを追加してください。": {
  "en": "Your shelf is empty. Add an EPUB / CBZ / ZIP (with images) file.",
  "zh": "书架是空的。请添加 EPUB / CBZ / ZIP（含图片）文件。",
  "ar": "الرف فارغ. أضف ملف EPUB / CBZ / ZIP (يحتوي على صور).",
  "it": "Lo scaffale è vuoto. Aggiungi un file EPUB / CBZ / ZIP (con immagini).",
  "ru": "Полка пуста. Добавьте файл EPUB / CBZ / ZIP (с изображениями)."
 },
 "削除": {
  "en": "Delete",
  "zh": "删除",
  "ar": "احذف",
  "it": "Elimina",
  "ru": "Удалить"
 },
 "この本を削除しますか？": {
  "en": "Delete this book?",
  "zh": "要删除这本书吗？",
  "ar": "حذف هذا الكتاب؟",
  "it": "Eliminare questo libro?",
  "ru": "Удалить эту книгу?"
 },
 "著者不明": {
  "en": "Unknown author",
  "zh": "作者不详",
  "ar": "مؤلف غير معروف",
  "it": "Autore sconosciuto",
  "ru": "Автор неизвестен"
 },
 "続きから": {
  "en": "Resume",
  "zh": "继续阅读",
  "ar": "استئناف",
  "it": "Riprendi",
  "ru": "Продолжить"
 },
 "本棚に戻る": {
  "en": "Back to shelf",
  "zh": "返回书架",
  "ar": "عودة إلى الرف",
  "it": "Torna allo scaffale",
  "ru": "Назад к полке"
 },
 "目次": {
  "en": "Contents",
  "zh": "目录",
  "ar": "المحتويات",
  "it": "Indice",
  "ru": "Содержание"
 },
 "目次はありません": {
  "en": "No table of contents",
  "zh": "没有目录",
  "ar": "لا يوجد فهرس محتويات",
  "it": "Nessun indice",
  "ru": "Нет содержания"
 },
 "文字サイズ": {
  "en": "Font size",
  "zh": "字体大小",
  "ar": "حجم الخط",
  "it": "Dimensione carattere",
  "ru": "Размер шрифта"
 },
 "ナイトモード": {
  "en": "Night mode",
  "zh": "夜间模式",
  "ar": "الوضع الليلي",
  "it": "Modalità notte",
  "ru": "Ночной режим"
 },
 "単ページ": {
  "en": "Single page",
  "zh": "单页",
  "ar": "صفحة واحدة",
  "it": "Pagina singola",
  "ru": "Одна страница"
 },
 "見開き": {
  "en": "Two-page spread",
  "zh": "双页跨页",
  "ar": "صفحتان متقابلتان",
  "it": "Doppia pagina",
  "ru": "Разворот"
 },
 "縦スクロール": {
  "en": "Vertical scroll",
  "zh": "竖向滚动",
  "ar": "تمرير عمودي",
  "it": "Scorrimento verticale",
  "ru": "Вертикальная прокрутка"
 },
 "{current} / {total} ページ": {
  "en": "Page {current} / {total}",
  "zh": "第 {current} / {total} 页",
  "ar": "صفحة {current} / {total}",
  "it": "Pagina {current} / {total}",
  "ru": "Страница {current} из {total}"
 },
 "{current} / {total} 章": {
  "en": "Chapter {current} / {total}",
  "zh": "第 {current} / {total} 章",
  "ar": "الفصل {current} / {total}",
  "it": "Capitolo {current} / {total}",
  "ru": "Глава {current} из {total}"
 },
 "読み込み中…": {
  "en": "Loading…",
  "zh": "加载中…",
  "ar": "جارٍ التحميل…",
  "it": "Caricamento…",
  "ru": "Загрузка…"
 },
 "対応していない形式です。対応形式は EPUB / CBZ / ZIP（画像入り）です。": {
  "en": "Unsupported format. Supported formats are EPUB / CBZ / ZIP (with images).",
  "zh": "不支持此格式。支持的格式为 EPUB / CBZ / ZIP（含图片）。",
  "ar": "تنسيق غير مدعوم. التنسيقات المدعومة هي EPUB / CBZ / ZIP (مع صور).",
  "it": "Formato non supportato. I formati supportati sono EPUB / CBZ / ZIP (con immagini).",
  "ru": "Неподдерживаемый формат. Поддерживаются EPUB / CBZ / ZIP (с изображениями)."
 },
 "本を追加できませんでした: {reason}": {
  "en": "Could not add the book: {reason}",
  "zh": "无法添加书籍：{reason}",
  "ar": "تعذّرت إضافة الكتاب: {reason}",
  "it": "Impossibile aggiungere il libro: {reason}",
  "ru": "Не удалось добавить книгу: {reason}"
 },
 "ファイルを開けませんでした: {reason}": {
  "en": "Could not open the file: {reason}",
  "zh": "无法打开文件：{reason}",
  "ar": "تعذّر فتح الملف: {reason}",
  "it": "Impossibile aprire il file: {reason}",
  "ru": "Не удалось открыть файл: {reason}"
 },
 "EPUBの構成ファイル container.xml が見つかりませんでした": {
  "en": "The EPUB container file (container.xml) was not found",
  "zh": "找不到 EPUB 的构成文件 container.xml",
  "ar": "لم يتم العثور على ملف حاوية EPUB (container.xml)",
  "it": "Il file contenitore EPUB (container.xml) non è stato trovato",
  "ru": "Не найден файл-контейнер EPUB (container.xml)"
 },
 "EPUBの目次情報（OPF）が見つかりませんでした": {
  "en": "The EPUB package document (OPF) was not found",
  "zh": "找不到 EPUB 的包文档（OPF）",
  "ar": "لم يتم العثور على مستند حزمة EPUB (OPF)",
  "it": "Il documento pacchetto EPUB (OPF) non è stato trovato",
  "ru": "Не найден пакетный документ EPUB (OPF)"
 },
 "表示できる本文がありませんでした": {
  "en": "No readable content was found",
  "zh": "找不到可显示的正文",
  "ar": "لم يتم العثور على محتوى قابل للقراءة",
  "it": "Nessun contenuto leggibile trovato",
  "ru": "Не найдено читаемого содержимого"
 },
 "画像ファイルが含まれていませんでした": {
  "en": "No image files were included",
  "zh": "不包含图片文件",
  "ar": "لا توجد ملفات صور مضمّنة",
  "it": "Nessun file immagine incluso",
  "ru": "Файлы изображений не найдены"
 },
 "ZIPの中に画像もEPUBの構成も見つかりませんでした": {
  "en": "The ZIP contains neither images nor an EPUB structure",
  "zh": "ZIP 中既没有图片，也没有 EPUB 结构",
  "ar": "لا يحتوي ZIP على صور ولا على بنية EPUB",
  "it": "Lo ZIP non contiene né immagini né una struttura EPUB",
  "ru": "В ZIP нет ни изображений, ни структуры EPUB"
 },
 "前へ": {
  "en": "Previous",
  "zh": "上一页",
  "ar": "السابق",
  "it": "Indietro",
  "ru": "Назад"
 },
 "次へ": {
  "en": "Next",
  "zh": "下一页",
  "ar": "التالي",
  "it": "Avanti",
  "ru": "Вперёд"
 },
 "保存データが見つかりませんでした": {
  "en": "The stored book data was not found",
  "zh": "找不到已保存的书籍数据",
  "ar": "لم يتم العثور على بيانات الكتاب المحفوظة",
  "it": "I dati salvati del libro non sono stati trovati",
  "ru": "Сохранённые данные книги не найдены"
 },
 "しおりは自動で保存されます": {
  "en": "Your place is saved automatically",
  "zh": "阅读位置会自动保存",
  "ar": "يُحفظ موضع القراءة تلقائيًا",
  "it": "La posizione viene salvata automaticamente",
  "ru": "Место чтения сохраняется автоматически"
 },
 "しおりを追加": {
  "en": "Add bookmark",
  "zh": "添加书签",
  "ar": "أضف إشارة مرجعية",
  "it": "Aggiungi segnalibro",
  "ru": "Добавить закладку"
 },
 "しおりを外す": {
  "en": "Remove bookmark",
  "zh": "移除书签",
  "ar": "إزالة الإشارة المرجعية",
  "it": "Rimuovi segnalibro",
  "ru": "Убрать закладку"
 },
 "しおり一覧": {
  "en": "Bookmarks",
  "zh": "书签列表",
  "ar": "الإشارات المرجعية",
  "it": "Segnalibri",
  "ru": "Закладки"
 },
 "しおりはまだありません": {
  "en": "No bookmarks yet",
  "zh": "还没有书签",
  "ar": "لا توجد إشارات مرجعية بعد",
  "it": "Nessun segnalibro",
  "ru": "Закладок пока нет"
 },
 "しおり {count} 件": {
  "en": "{count} bookmark(s)",
  "zh": "{count} 个书签",
  "ar": "{count} إشارة مرجعية",
  "it": "{count} segnalibri",
  "ru": "Закладок: {count}"
 },
 "タイトル・著者で検索": {
  "en": "Search by title or author",
  "zh": "按标题或作者搜索",
  "ar": "ابحث بالعنوان أو المؤلف",
  "it": "Cerca per titolo o autore",
  "ru": "Поиск по названию или автору"
 },
 "並び替え": {
  "en": "Sort",
  "zh": "排序",
  "ar": "ترتيب",
  "it": "Ordina",
  "ru": "Сортировка"
 },
 "追加が新しい順": {
  "en": "Newest first",
  "zh": "最近添加",
  "ar": "الأحدث أولًا",
  "it": "Più recenti",
  "ru": "Сначала новые"
 },
 "タイトル順": {
  "en": "Title",
  "zh": "标题",
  "ar": "العنوان",
  "it": "Titolo",
  "ru": "По названию"
 },
 "著者順": {
  "en": "Author",
  "zh": "作者",
  "ar": "المؤلف",
  "it": "Autore",
  "ru": "По автору"
 },
 "サイズが大きい順": {
  "en": "Largest first",
  "zh": "大小从大到小",
  "ar": "الأكبر أولًا",
  "it": "Più grandi",
  "ru": "Сначала большие"
 },
 "該当する本がありません": {
  "en": "No matching books",
  "zh": "没有匹配的书籍",
  "ar": "لا توجد كتب مطابقة",
  "it": "Nessun libro corrispondente",
  "ru": "Подходящих книг нет"
 },
 "行間": {
  "en": "Line spacing",
  "zh": "行距",
  "ar": "تباعد الأسطر",
  "it": "Interlinea",
  "ru": "Межстрочный интервал"
 },
 "読了率": {
  "en": "Progress",
  "zh": "阅读进度",
  "ar": "التقدم",
  "it": "Progresso",
  "ru": "Прогресс"
 }
};

registerDict(dict);
export default dict;
