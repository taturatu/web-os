// External-site browsing pass UI strings (2026-12-30).
// Wording rule (owner instruction「かかないでね」): never announce a
// shorter later pass duration nor any repeat-visit schedule — only
// the pass name and honest remaining-time style copy.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  "外部サイト閲覧パス": {
    en: "External site browsing pass",
    zh: "外部网站浏览通行证",
    ar: "تصريح تصفح المواقع الخارجية",
    it: "Pass di navigazione per siti esterni",
    ru: "Пропуск для просмотра внешних сайтов",
  },
  "外部サイト閲覧パスが有効です": {
    en: "The external site browsing pass is active",
    zh: "外部网站浏览通行证已生效",
    ar: "تصريح تصفح المواقع الخارجية مُفعّل",
    it: "Il pass di navigazione per siti esterni è attivo",
    ru: "Пропуск для просмотра внешних сайтов активен",
  },
  "無料の閲覧枠（5サイト）を使い切りました。外部サイトを引き続き見るには、広告を1回見て外部サイト閲覧パスを開放してください。": {
    en: "You've used the free browsing allowance (5 sites). To keep viewing external sites, watch one ad to unlock the external site browsing pass.",
    zh: "免费浏览额度（5个网站）已用完。要继续浏览外部网站，请观看一次广告以解锁外部网站浏览通行证。",
    ar: "لقد استخدمت الحصة المجانية للتصفح (5 مواقع). لمواصلة تصفح المواقع الخارجية، شاهد إعلانًا واحدًا لفتح تصريح تصفح المواقع الخارجية.",
    it: "Hai esaurito la quota gratuita di navigazione (5 siti). Per continuare a vedere siti esterni, guarda un annuncio per sbloccare il pass di navigazione per siti esterni.",
    ru: "Вы использовали бесплатный лимит просмотра (5 сайтов). Чтобы продолжить просмотр внешних сайтов, посмотрите одну рекламу и откройте пропуск для просмотра внешних сайтов.",
  },
  "広告を見る": {
    en: "Watch an ad",
    zh: "观看广告",
    ar: "شاهد إعلانًا",
    it: "Guarda un annuncio",
    ru: "Посмотреть рекламу",
  },
  "広告のページから戻ると、自動でパスが有効になります。": {
    en: "When you come back from the ad page, the pass is activated automatically.",
    zh: "从广告页面返回后，通行证会自动生效。",
    ar: "عند العودة من صفحة الإعلان، يتم تفعيل التصريح تلقائيًا.",
    it: "Quando torni dalla pagina dell'annuncio, il pass si attiva automaticamente.",
    ru: "После возврата со страницы рекламы пропуск активируется автоматически.",
  },
  "前のページに戻る": {
    en: "Back to the previous page",
    zh: "返回上一页",
    ar: "العودة إلى الصفحة السابقة",
    it: "Torna alla pagina precedente",
    ru: "Вернуться на предыдущую страницу",
  },
  "残り {time}": {
    en: "{time} remaining",
    zh: "剩余 {time}",
    ar: "المتبقي {time}",
    it: "{time} rimanenti",
    ru: "Осталось {time}",
  },
  "{days}日 {hours}時間": {
    en: "{days}d {hours}h",
    zh: "{days}天{hours}小时",
    ar: "{days} يوم {hours} ساعة",
    it: "{days}g {hours}h",
    ru: "{days} д {hours} ч",
  },
  "{hours}時間 {minutes}分": {
    en: "{hours}h {minutes}m",
    zh: "{hours}小时{minutes}分",
    ar: "{hours} ساعة {minutes} دقيقة",
    it: "{hours}h {minutes}m",
    ru: "{hours} ч {minutes} мин",
  },
  "{minutes}分": {
    en: "{minutes}m",
    zh: "{minutes}分钟",
    ar: "{minutes} دقيقة",
    it: "{minutes}m",
    ru: "{minutes} мин",
  },
};

registerDict(dict);
