// Dictionary (scope: WebClipperApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "Web魚拓クリッパー": {
  "en": "Web Clipper (page archiver)",
  "zh": "网页存档剪藏",
  "ar": "أرشيف صفحات الويب",
  "it": "Archivio pagine web",
  "ru": "Архиватор веб-страниц"
 },
 "URLのページを取得し、CSSと画像を可能な範囲で取り込んだ単一HTMLファイルとして保存します。魚拓は見た目の保存が目的のため、スクリプトは除去されます。": {
  "en": "Fetches a page by URL and saves it as a single HTML file with CSS and images inlined as far as possible. Archiving preserves appearance, so scripts are removed.",
  "zh": "按 URL 获取页面，并尽可能将 CSS 和图片内嵌，保存为单个 HTML 文件。存档以保存外观为目的，因此会移除脚本。",
  "ar": "يجلب صفحة عبر الرابط ويحفظها كملف HTML واحد مع تضمين CSS والصور قدر الإمكان. الأرشفة تحفظ المظهر، لذا تُزال النصوص البرمجية.",
  "it": "Recupera una pagina tramite URL e la salva come unico file HTML con CSS e immagini incorporati per quanto possibile. L'archiviazione conserva l'aspetto, quindi gli script vengono rimossi.",
  "ru": "Загружает страницу по URL и сохраняет её как единый HTML-файл с встроенными CSS и изображениями, насколько это возможно. Архив сохраняет внешний вид, поэтому скрипты удаляются."
 },
 "ページのURL": {
  "en": "Page URL",
  "zh": "页面 URL",
  "ar": "رابط الصفحة",
  "it": "URL della pagina",
  "ru": "URL страницы"
 },
 "取得する": {
  "en": "Fetch & save",
  "zh": "获取并保存",
  "ar": "اجلب واحفظ",
  "it": "Recupera e salva",
  "ru": "Загрузить и сохранить"
 },
 "取得中…": {
  "en": "Fetching…",
  "zh": "获取中…",
  "ar": "جارٍ الجلب…",
  "it": "Recupero…",
  "ru": "Загрузка…"
 },
 "取得に失敗しました: {reason}": {
  "en": "Fetch failed: {reason}",
  "zh": "获取失败：{reason}",
  "ar": "فشل الجلب: {reason}",
  "it": "Recupero non riuscito: {reason}",
  "ru": "Не удалось загрузить: {reason}"
 },
 "HTTP {status} {statusText}": {
  "en": "HTTP {status} {statusText}",
  "zh": "HTTP {status} {statusText}",
  "ar": "HTTP {status} {statusText}",
  "it": "HTTP {status} {statusText}",
  "ru": "HTTP {status} {statusText}"
 },
 "URLの形式が正しくありません": {
  "en": "The URL is not valid",
  "zh": "URL 格式不正确",
  "ar": "الرابط غير صالح",
  "it": "L'URL non è valido",
  "ru": "Некорректный URL"
 },
 "リダイレクトが多すぎて取得できませんでした": {
  "en": "Too many redirects — could not fetch the page",
  "zh": "重定向次数过多，无法获取页面",
  "ar": "إعادة توجيه كثيرة جدًا — تعذّر جلب الصفحة",
  "it": "Troppi reindirizzamenti: impossibile recuperare la pagina",
  "ru": "Слишком много перенаправлений — страницу загрузить не удалось"
 },
 "取得した内容はHTMLではありませんでした（Content-Type: {type}）": {
  "en": "The fetched content was not HTML (Content-Type: {type})",
  "zh": "获取到的内容不是 HTML（Content-Type：{type}）",
  "ar": "المحتوى الذي تم جلبه ليس HTML (Content-Type: {type})",
  "it": "Il contenuto recuperato non era HTML (Content-Type: {type})",
  "ru": "Загруженное содержимое не является HTML (Content-Type: {type})"
 },
 "プレビュー": {
  "en": "Preview",
  "zh": "预览",
  "ar": "معاينة",
  "it": "Anteprima",
  "ru": "Предпросмотр"
 },
 "ダウンロード": {
  "en": "Download",
  "zh": "下载",
  "ar": "تنزيل",
  "it": "Scarica",
  "ru": "Скачать"
 },
 "ファイル名": {
  "en": "File name",
  "zh": "文件名",
  "ar": "اسم الملف",
  "it": "Nome file",
  "ru": "Имя файла"
 },
 "元のURL": {
  "en": "Source URL",
  "zh": "原始 URL",
  "ar": "الرابط الأصلي",
  "it": "URL di origine",
  "ru": "Исходный URL"
 },
 "最終URL": {
  "en": "Final URL",
  "zh": "最终 URL",
  "ar": "الرابط النهائي",
  "it": "URL finale",
  "ru": "Итоговый URL"
 },
 "文字コード: {charset}": {
  "en": "Character encoding: {charset}",
  "zh": "字符编码：{charset}",
  "ar": "ترميز الأحرف: {charset}",
  "it": "Codifica caratteri: {charset}",
  "ru": "Кодировка: {charset}"
 },
 "CSS取り込み: {ok}件 / 失敗 {ng}件": {
  "en": "CSS inlined: {ok} / failed: {ng}",
  "zh": "已内嵌 CSS：{ok} 个 / 失败 {ng} 个",
  "ar": "CSS المضمّن: {ok} / فشل: {ng}",
  "it": "CSS incorporati: {ok} / non riusciti: {ng}",
  "ru": "CSS встроено: {ok} / ошибок: {ng}"
 },
 "画像取り込み: {ok}件 / 失敗 {ng}件": {
  "en": "Images inlined: {ok} / failed: {ng}",
  "zh": "已内嵌图片：{ok} 张 / 失败 {ng} 张",
  "ar": "الصور المضمّنة: {ok} / فشل: {ng}",
  "it": "Immagini incorporate: {ok} / non riuscite: {ng}",
  "ru": "Изображений встроено: {ok} / ошибок: {ng}"
 },
 "VFSに保存しました": {
  "en": "Saved to the VFS",
  "zh": "已保存到 VFS",
  "ar": "تم الحفظ في VFS",
  "it": "Salvato nel VFS",
  "ru": "Сохранено в VFS"
 },
 "保存履歴": {
  "en": "Saved pages",
  "zh": "保存记录",
  "ar": "الصفحات المحفوظة",
  "it": "Pagine salvate",
  "ru": "Сохранённые страницы"
 },
 "保存履歴はまだありません": {
  "en": "No saved pages yet",
  "zh": "暂无保存记录",
  "ar": "لا توجد صفحات محفوظة بعد",
  "it": "Nessuna pagina salvata",
  "ru": "Сохранённых страниц пока нет"
 },
 "開く": {
  "en": "Open",
  "zh": "打开",
  "ar": "افتح",
  "it": "Apri",
  "ru": "Открыть"
 },
 "削除": {
  "en": "Delete",
  "zh": "删除",
  "ar": "احذف",
  "it": "Elimina",
  "ru": "Удалить"
 },
 "この保存を削除しますか？": {
  "en": "Delete this saved page?",
  "zh": "要删除这条保存记录吗？",
  "ar": "حذف هذه الصفحة المحفوظة؟",
  "it": "Eliminare questa pagina salvata?",
  "ru": "Удалить эту сохранённую страницу?"
 },
 "保存履歴を検索": {
  "en": "Search saved pages",
  "zh": "搜索保存记录",
  "ar": "ابحث في الصفحات المحفوظة",
  "it": "Cerca nelle pagine salvate",
  "ru": "Поиск по сохранённым страницам"
 },
 "タイトル・URL・タグで検索": {
  "en": "Search by title, URL or tag",
  "zh": "按标题、URL 或标签搜索",
  "ar": "ابحث بالعنوان أو الرابط أو الوسم",
  "it": "Cerca per titolo, URL o tag",
  "ru": "Поиск по названию, URL или тегу"
 },
 "並び替え": {
  "en": "Sort",
  "zh": "排序",
  "ar": "ترتيب",
  "it": "Ordina",
  "ru": "Сортировка"
 },
 "新しい順": {
  "en": "Newest first",
  "zh": "最新优先",
  "ar": "الأحدث أولاً",
  "it": "Più recenti prima",
  "ru": "Сначала новые"
 },
 "古い順": {
  "en": "Oldest first",
  "zh": "最早优先",
  "ar": "الأقدم أولاً",
  "it": "Meno recenti prima",
  "ru": "Сначала старые"
 },
 "サイズが大きい順": {
  "en": "Largest first",
  "zh": "从大到小",
  "ar": "الأكبر أولاً",
  "it": "Più grandi prima",
  "ru": "Сначала большие"
 },
 "タイトル順": {
  "en": "By title",
  "zh": "按标题",
  "ar": "حسب العنوان",
  "it": "Per titolo",
  "ru": "По названию"
 },
 "{shown}件 / 全{total}件（合計 {size} KB）": {
  "en": "{shown} of {total} pages ({size} KB total)",
  "zh": "{shown} / 共 {total} 条（合计 {size} KB）",
  "ar": "{shown} من {total} صفحة (المجموع {size} KB)",
  "it": "{shown} di {total} pagine ({size} KB in totale)",
  "ru": "{shown} из {total} страниц (всего {size} КБ)"
 },
 "検索に一致する保存はありません": {
  "en": "No saved pages match your search",
  "zh": "没有符合搜索条件的保存记录",
  "ar": "لا توجد صفحات محفوظة مطابقة للبحث",
  "it": "Nessuna pagina salvata corrisponde alla ricerca",
  "ru": "Нет сохранённых страниц, соответствующих поиску"
 },
 "このタグで絞り込む": {
  "en": "Filter by this tag",
  "zh": "按此标签筛选",
  "ar": "تصفية بهذا الوسم",
  "it": "Filtra per questo tag",
  "ru": "Фильтр по этому тегу"
 },
 "タグ（カンマ区切り）": {
  "en": "Tags (comma separated)",
  "zh": "标签（逗号分隔）",
  "ar": "الوسوم (مفصولة بفواصل)",
  "it": "Tag (separati da virgola)",
  "ru": "Теги (через запятую)"
 },
 "タグ": {
  "en": "Tags",
  "zh": "标签",
  "ar": "الوسوم",
  "it": "Tag",
  "ru": "Теги"
 },
 "保存したファイルがVFSに見つかりませんでした": {
  "en": "The saved file was not found in the VFS",
  "zh": "在 VFS 中找不到已保存的文件",
  "ar": "لم يتم العثور على الملف المحفوظ في VFS",
  "it": "Il file salvato non è stato trovato nel VFS",
  "ru": "Сохранённый файл не найден в VFS"
 },
 "無題のページ": {
  "en": "Untitled page",
  "zh": "无标题页面",
  "ar": "صفحة بدون عنوان",
  "it": "Pagina senza titolo",
  "ru": "Страница без названия"
 },
 "URLを入力して取得すると、ここにプレビューが表示されます": {
  "en": "Enter a URL and fetch a page to preview it here",
  "zh": "输入 URL 并获取页面后，预览会显示在这里",
  "ar": "أدخل رابطًا واجلب صفحة لمعاينتها هنا",
  "it": "Inserisci un URL e recupera una pagina per vederne l'anteprima qui",
  "ru": "Введите URL и загрузите страницу, чтобы увидеть её здесь"
 },
 "文字コード {charset} を解釈できなかったため、UTF-8として読みました。文字化けする場合があります": {
  "en": "Could not decode character encoding {charset}; read as UTF-8 instead. Some characters may be garbled.",
  "zh": "无法解析字符编码 {charset}，已按 UTF-8 读取，部分字符可能出现乱码。",
  "ar": "تعذّر فك ترميز {charset}؛ تمت القراءة كـ UTF-8. قد تظهر بعض الأحرف مشوّهة.",
  "it": "Impossibile decodificare la codifica {charset}: letto come UTF-8. Alcuni caratteri potrebbero risultare alterati.",
  "ru": "Не удалось декодировать кодировку {charset}; прочитано как UTF-8. Некоторые символы могут быть искажены."
 }
};

registerDict(dict);
export default dict;
