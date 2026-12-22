// Dictionary (scope: RssReaderApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "RSSリーダー": {
  "en": "RSS Reader",
  "zh": "RSS 阅读器",
  "ar": "قارئ RSS",
  "it": "Lettore RSS",
  "ru": "RSS-читалка"
 },
 "未読 {count} 件": {
  "en": "{count} unread",
  "zh": "{count} 条未读",
  "ar": "{count} غير مقروءة",
  "it": "{count} non letti",
  "ru": "{count} непрочит."
 },
 "すべて更新": {
  "en": "Refresh all",
  "zh": "全部更新",
  "ar": "تحديث الكل",
  "it": "Aggiorna tutto",
  "ru": "Обновить всё"
 },
 "更新中…": {
  "en": "Refreshing…",
  "zh": "更新中…",
  "ar": "جارٍ التحديث…",
  "it": "Aggiornamento…",
  "ru": "Обновление…"
 },
 "更新": {
  "en": "Refresh",
  "zh": "更新",
  "ar": "تحديث",
  "it": "Aggiorna",
  "ru": "Обновить"
 },
 "OPMLをエクスポート": {
  "en": "Export OPML",
  "zh": "导出 OPML",
  "ar": "تصدير OPML",
  "it": "Esporta OPML",
  "ru": "Экспорт OPML"
 },
 "OPMLをインポート": {
  "en": "Import OPML",
  "zh": "导入 OPML",
  "ar": "استيراد OPML",
  "it": "Importa OPML",
  "ru": "Импорт OPML"
 },
 "フィードURL": {
  "en": "Feed URL",
  "zh": "订阅源 URL",
  "ar": "رابط الخلاصة",
  "it": "URL del feed",
  "ru": "URL ленты"
 },
 "追加": {
  "en": "Add",
  "zh": "添加",
  "ar": "إضافة",
  "it": "Aggiungi",
  "ru": "Добавить"
 },
 "購読リスト": {
  "en": "Subscriptions",
  "zh": "订阅列表",
  "ar": "الاشتراكات",
  "it": "Iscrizioni",
  "ru": "Подписки"
 },
 "すべてのフィード": {
  "en": "All feeds",
  "zh": "所有订阅源",
  "ar": "كل الخلاصات",
  "it": "Tutti i feed",
  "ru": "Все ленты"
 },
 "最終更新：{time}": {
  "en": "Last updated: {time}",
  "zh": "上次更新：{time}",
  "ar": "آخر تحديث: {time}",
  "it": "Ultimo aggiornamento: {time}",
  "ru": "Обновлено: {time}"
 },
 "購読を解除": {
  "en": "Unsubscribe",
  "zh": "取消订阅",
  "ar": "إلغاء الاشتراك",
  "it": "Annulla iscrizione",
  "ru": "Отписаться"
 },
 "フィードを追加すると記事がここに表示されます。": {
  "en": "Add a feed and its articles will appear here.",
  "zh": "添加订阅源后，文章会显示在这里。",
  "ar": "أضف خلاصة وستظهر مقالاتها هنا.",
  "it": "Aggiungi un feed e i suoi articoli appariranno qui.",
  "ru": "Добавьте ленту, и её статьи появятся здесь."
 },
 "おすすめフィード": {
  "en": "Suggested feeds",
  "zh": "推荐订阅源",
  "ar": "خلاصات مقترحة",
  "it": "Feed suggeriti",
  "ru": "Рекомендуемые ленты"
 },
 "記事": {
  "en": "Articles",
  "zh": "文章",
  "ar": "المقالات",
  "it": "Articoli",
  "ru": "Статьи"
 },
 "{count} 件の記事": {
  "en": "{count} articles",
  "zh": "{count} 篇文章",
  "ar": "{count} مقالات",
  "it": "{count} articoli",
  "ru": "{count} статей"
 },
 "すべて既読にする": {
  "en": "Mark all as read",
  "zh": "全部标为已读",
  "ar": "تعليم الكل كمقروء",
  "it": "Segna tutto come letto",
  "ru": "Отметить всё прочитанным"
 },
 "記事を選ぶと抜粋が表示されます。": {
  "en": "Select an article to see its excerpt.",
  "zh": "选择一篇文章即可查看其摘要。",
  "ar": "اختر مقالًا لعرض مقتطف منه.",
  "it": "Seleziona un articolo per vederne l'estratto.",
  "ru": "Выберите статью, чтобы увидеть её отрывок."
 },
 "元の記事を開く": {
  "en": "Open the original article",
  "zh": "打开原文",
  "ar": "افتح المقال الأصلي",
  "it": "Apri l'articolo originale",
  "ru": "Открыть оригинал статьи"
 },
 "フィードの解析に失敗しました。": {
  "en": "Failed to parse the feed.",
  "zh": "订阅源解析失败。",
  "ar": "تعذّر تحليل الخلاصة.",
  "it": "Impossibile analizzare il feed.",
  "ru": "Не удалось разобрать ленту."
 },
 "取得に失敗しました（{status}）": {
  "en": "Fetch failed ({status})",
  "zh": "获取失败（{status}）",
  "ar": "فشل الجلب ({status})",
  "it": "Recupero non riuscito ({status})",
  "ru": "Не удалось получить ({status})"
 },
 "取得に失敗しました：{message}": {
  "en": "Fetch failed: {message}",
  "zh": "获取失败：{message}",
  "ar": "فشل الجلب: {message}",
  "it": "Recupero non riuscito: {message}",
  "ru": "Не удалось получить: {message}"
 },
 "URLを入力してください。": {
  "en": "Enter a URL.",
  "zh": "请输入 URL。",
  "ar": "أدخل رابطًا.",
  "it": "Inserisci un URL.",
  "ru": "Введите URL."
 },
 "すでに登録されているフィードです。": {
  "en": "This feed is already subscribed.",
  "zh": "该订阅源已添加。",
  "ar": "هذه الخلاصة مشترك بها بالفعل.",
  "it": "Questo feed è già presente.",
  "ru": "Эта лента уже добавлена."
 },
 "OPMLから {count} 件のフィードを読み込みました。": {
  "en": "Imported {count} feeds from OPML.",
  "zh": "已从 OPML 导入 {count} 个订阅源。",
  "ar": "تم استيراد {count} خلاصات من OPML.",
  "it": "Importati {count} feed da OPML.",
  "ru": "Импортировано лент из OPML: {count}."
 },
 "OPMLの読み込みに失敗しました。": {
  "en": "Failed to load the OPML file.",
  "zh": "OPML 文件读取失败。",
  "ar": "تعذّرت قراءة ملف OPML.",
  "it": "Impossibile leggere il file OPML.",
  "ru": "Не удалось прочитать файл OPML."
 },
 "記事を検索": {
  "en": "Search articles",
  "zh": "搜索文章",
  "ar": "بحث في المقالات",
  "it": "Cerca articoli",
  "ru": "Поиск статей"
 },
 "未読のみ": {
  "en": "Unread only",
  "zh": "仅未读",
  "ar": "غير المقروءة فقط",
  "it": "Solo non letti",
  "ru": "Только непрочитанные"
 },
 "お気に入りのみ": {
  "en": "Favorites only",
  "zh": "仅收藏",
  "ar": "المفضلة فقط",
  "it": "Solo preferiti",
  "ru": "Только избранное"
 },
 "並び替え：{order}": {
  "en": "Sort: {order}",
  "zh": "排序：{order}",
  "ar": "الترتيب: {order}",
  "it": "Ordina: {order}",
  "ru": "Сортировка: {order}"
 },
 "新しい順": {
  "en": "Newest first",
  "zh": "从新到旧",
  "ar": "الأحدث أولًا",
  "it": "Più recenti prima",
  "ru": "Сначала новые"
 },
 "古い順": {
  "en": "Oldest first",
  "zh": "从旧到新",
  "ar": "الأقدم أولًا",
  "it": "Più vecchi prima",
  "ru": "Сначала старые"
 },
 "お気に入りに追加": {
  "en": "Add to favorites",
  "zh": "加入收藏",
  "ar": "إضافة إلى المفضلة",
  "it": "Aggiungi ai preferiti",
  "ru": "В избранное"
 },
 "お気に入りから外す": {
  "en": "Remove from favorites",
  "zh": "取消收藏",
  "ar": "إزالة من المفضلة",
  "it": "Rimuovi dai preferiti",
  "ru": "Убрать из избранного"
 },
 "お気に入り済み": {
  "en": "Favorited",
  "zh": "已收藏",
  "ar": "في المفضلة",
  "it": "Nei preferiti",
  "ru": "В избранном"
 },
  "未読に戻す": {
  "en": "Mark as unread",
  "zh": "标为未读",
  "ar": "تعليم كغير مقروء",
  "it": "Segna come non letto",
  "ru": "Отметить непрочитанным"
 },
 "既読にする": {
  "en": "Mark as read",
  "zh": "标为已读",
  "ar": "تعليم كمقروء",
  "it": "Segna come letto",
  "ru": "Отметить прочитанным"
 },
 "条件に合う記事がありません。": {
  "en": "No articles match the current filters.",
  "zh": "没有符合条件的文章。",
  "ar": "لا توجد مقالات تطابق عوامل التصفية الحالية.",
  "it": "Nessun articolo corrisponde ai filtri attuali.",
  "ru": "Нет статей, соответствующих фильтрам."
 }
};

registerDict(dict);
export default dict;
