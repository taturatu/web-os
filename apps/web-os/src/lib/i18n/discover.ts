// Discoverability strings (2026-12-30): the always-visible DiscoverBar
// (Spotlight search pill + tour / feedback / games entries) and the
// owner-visible Appearance skin section in Settings.
// Registered as its own module so the auto-generated dicts stay untouched.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  // --- DiscoverBar: Spotlight search pill ---
  "アプリや機能を検索…": {
    en: "Search apps and features…",
    zh: "搜索应用和功能…",
    ar: "ابحث في التطبيقات والميزات…",
    it: "Cerca app e funzioni…",
    ru: "Поиск приложений и функций…",
  },
  "Spotlight検索を開く（Ctrl+K）": {
    en: "Open Spotlight search (Ctrl+K)",
    zh: "打开 Spotlight 搜索（Ctrl+K）",
    ar: "افتح بحث Spotlight (Ctrl+K)",
    it: "Apri la ricerca Spotlight (Ctrl+K)",
    ru: "Открыть поиск Spotlight (Ctrl+K)",
  },

  // --- DiscoverBar: guided tour ---
  "ツアー": {
    en: "Tour",
    zh: "导览",
    ar: "جولة",
    it: "Tour",
    ru: "Тур",
  },
  "30秒ガイドツアーを見る": {
    en: "Take the 30-second guided tour",
    zh: "观看30秒引导导览",
    ar: "ابدأ الجولة الإرشادية (30 ثانية)",
    it: "Guarda il tour guidato di 30 secondi",
    ru: "Пройти 30-секундный тур",
  },
  "30秒ガイドツアーをもう一度見る": {
    en: "Watch the 30-second guided tour again",
    zh: "再看一遍30秒引导导览",
    ar: "شاهد الجولة الإرشادية (30 ثانية) مرة أخرى",
    it: "Rivedi il tour guidato di 30 secondi",
    ru: "Пройти 30-секундный тур ещё раз",
  },

  // --- DiscoverBar: feedback ---
  "フィードバック": {
    en: "Feedback",
    zh: "反馈",
    ar: "ملاحظات",
    it: "Feedback",
    ru: "Отзыв",
  },
  "改善点・不具合を伝える（フィードバック）": {
    en: "Share an idea or report a problem (Feedback)",
    zh: "反馈建议或报告问题（反馈）",
    ar: "أرسل فكرة أو أبلغ عن مشكلة (ملاحظات)",
    it: "Suggerisci un'idea o segnala un problema (Feedback)",
    ru: "Предложить идею или сообщить о проблеме (Отзыв)",
  },
  "フィードバック（この版では送信できません。下書きは端末に残せます）": {
    en: "Feedback (sending is unavailable in this edition; drafts stay on this device)",
    zh: "反馈（此版本无法发送，草稿可保存在本设备）",
    ar: "ملاحظات (الإرسال غير متاح في هذه النسخة؛ تبقى المسودات على هذا الجهاز)",
    it: "Feedback (in questa edizione l'invio non è disponibile; le bozze restano sul dispositivo)",
    ru: "Отзыв (в этой версии отправка недоступна; черновики остаются на устройстве)",
  },

  // --- DiscoverBar: games ---
  "ゲーム": {
    en: "Games",
    zh: "游戏",
    ar: "الألعاب",
    it: "Giochi",
    ru: "Игры",
  },
  "ゲームの棚を開く（ゲーム一覧）": {
    en: "Open the Games shelf (game list)",
    zh: "打开游戏架（游戏列表）",
    ar: "افتح رف الألعاب (قائمة الألعاب)",
    it: "Apri la raccolta Giochi (elenco giochi)",
    ru: "Открыть полку «Игры» (список игр)",
  },

  // --- Settings: Appearance skin section ---
  "外観": {
    en: "Appearance",
    zh: "外观",
    ar: "المظهر",
    it: "Aspetto",
    ru: "Оформление",
  },
  "外観モードとスキン": {
    en: "Appearance mode and skins",
    zh: "外观模式与皮肤",
    ar: "وضع المظهر والسمات",
    it: "Modalità aspetto e skin",
    ru: "Режим оформления и скины",
  },
  "外観モード（ライト／ダーク）": {
    en: "Appearance mode (light / dark)",
    zh: "外观模式（浅色／深色）",
    ar: "وضع المظهر (فاتح / داكن)",
    it: "Modalità aspetto (chiaro / scuro)",
    ru: "Режим оформления (светлый / тёмный)",
  },
  "外観スキン（ワンタップで一括切替）": {
    en: "Appearance skins (one-tap switch)",
    zh: "外观皮肤（一键切换）",
    ar: "سمات المظهر (تبديل بنقرة واحدة)",
    it: "Skin di aspetto (cambio con un tocco)",
    ru: "Скины оформления (смена одним нажатием)",
  },
  "テーマ・壁紙・アクセント・ガラス効果をまとめて切り替えます": {
    en: "Switches the theme, wallpaper, accent colour and glass effect together",
    zh: "一并切换主题、壁纸、强调色和玻璃效果",
    ar: "يبدّل السمة والخلفية ولون التمييز وتأثير الزجاج معًا",
    it: "Cambia insieme tema, sfondo, colore d'accento ed effetto vetro",
    ru: "Меняет сразу тему, обои, акцентный цвет и эффект стекла",
  },
  "使用中": {
    en: "In use",
    zh: "使用中",
    ar: "قيد الاستخدام",
    it: "In uso",
    ru: "Используется",
  },
  "ほかのテーマは「デザイン（レイアウト）」の一覧からも選べます（Windows 95・Cyberpunk など）": {
    en: "Other themes are also available in the “Design (layout)” list (Windows 95, Cyberpunk, …)",
    zh: "其他主题也可以从「设计（布局）」列表中选择（Windows 95、Cyberpunk 等）",
    ar: "يمكنك أيضًا اختيار سمات أخرى من قائمة «التصميم (التخطيط)» (Windows 95 وCyberpunk وغيرهما)",
    it: "Altri temi sono disponibili anche nell'elenco «Design (layout)» (Windows 95, Cyberpunk, …)",
    ru: "Другие темы также доступны в списке «Дизайн (макет)» (Windows 95, Cyberpunk и др.)",
  },
  "macOS 風": {
    en: "macOS style",
    zh: "macOS 风格",
    ar: "بأسلوب macOS",
    it: "Stile macOS",
    ru: "В стиле macOS",
  },
  "Windows 11 風": {
    en: "Windows 11 style",
    zh: "Windows 11 风格",
    ar: "بأسلوب Windows 11",
    it: "Stile Windows 11",
    ru: "В стиле Windows 11",
  },
  "レトロ Win95 風": {
    en: "Retro Win95 style",
    zh: "复古 Win95 风格",
    ar: "بأسلوب Win95 الكلاسيكي",
    it: "Stile Win95 retrò",
    ru: "Ретро-стиль Win95",
  },
  "サイバーパンク風": {
    en: "Cyberpunk style",
    zh: "赛博朋克风格",
    ar: "بأسلوب السايبربانك",
    it: "Stile cyberpunk",
    ru: "В стиле киберпанк",
  },
  "上メニューバー＋下ドック、信号機ボタン、半透明ガラス": {
    en: "Top menu bar + bottom Dock, traffic-light buttons, translucent glass",
    zh: "顶部菜单栏＋底部程序坞、红绿灯按钮、半透明玻璃",
    ar: "شريط قوائم علوي + شريط سفلي، أزرار الإشارة، زجاج شفاف",
    it: "Barra menu in alto + Dock in basso, pulsanti semaforo, vetro traslucido",
    ru: "Верхняя строка меню + нижний док, кнопки-«светофор», полупрозрачное стекло",
  },
  "中央寄せタスクバー、角丸とすりガラスのパネル": {
    en: "Centred taskbar, rounded corners and frosted-glass panels",
    zh: "居中任务栏、圆角与毛玻璃面板",
    ar: "شريط مهام في الوسط، زوايا مستديرة ولوحات زجاجية ضبابية",
    it: "Barra delle applicazioni centrata, angoli arrotondati e pannelli in vetro smerigliato",
    ru: "Панель задач по центру, скруглённые углы и панели из матового стекла",
  },
  "グレーの立体ボタン、青いタイトルバー、ティールの背景": {
    en: "Grey 3-D buttons, blue title bar, teal background",
    zh: "灰色立体按钮、蓝色标题栏、青绿色背景",
    ar: "أزرار رمادية مجسّمة، شريط عنوان أزرق، خلفية بلون التركواز",
    it: "Pulsanti grigi in rilievo, barra del titolo blu, sfondo verde acqua",
    ru: "Серые объёмные кнопки, синяя строка заголовка, бирюзовый фон",
  },
  "ネオンの発光枠、暗いガラス窓、走査線のオーバーレイ": {
    en: "Glowing neon borders, dark glass windows, scan-line overlay",
    zh: "霓虹发光边框、深色玻璃窗、扫描线叠加",
    ar: "إطارات نيون متوهجة، نوافذ زجاجية داكنة، تراكب خطوط المسح",
    it: "Bordi al neon luminosi, finestre in vetro scuro, sovrapposizione di linee di scansione",
    ru: "Светящиеся неоновые рамки, тёмные стеклянные окна, наложение строк развёртки",
  },

  // --- Settings: appearance extras moved with the skins ---
  "ウィンドウのすりガラス（半透明ぼかし）": {
    en: "Frosted-glass windows (translucent blur)",
    zh: "窗口毛玻璃（半透明模糊）",
    ar: "نوافذ زجاجية ضبابية (تمويه شفاف)",
    it: "Finestre in vetro smerigliato (sfocatura traslucida)",
    ru: "Матовые стеклянные окна (полупрозрачное размытие)",
  },
  "ウィンドウの背景をぼかして半透明にします": {
    en: "Blurs window backgrounds and makes them translucent",
    zh: "模糊窗口背景并使其半透明",
    ar: "يضبّب خلفيات النوافذ ويجعلها شفافة",
    it: "Sfoca lo sfondo delle finestre rendendolo traslucido",
    ru: "Размывает фон окон и делает его полупрозрачным",
  },
  "システム効果音（Web Audio合成）": {
    en: "System sounds (Web Audio synthesis)",
    zh: "系统音效（Web Audio 合成）",
    ar: "أصوات النظام (توليف Web Audio)",
    it: "Suoni di sistema (sintesi Web Audio)",
    ru: "Системные звуки (синтез Web Audio)",
  },
  "起動音・ウィンドウ開閉・通知・クリック音": {
    en: "Startup, window open/close, notification and click sounds",
    zh: "启动音、窗口开关、通知、点击音",
    ar: "أصوات البدء وفتح/إغلاق النوافذ والإشعارات والنقر",
    it: "Suoni di avvio, apertura/chiusura finestre, notifiche e clic",
    ru: "Звуки запуска, открытия/закрытия окон, уведомлений и клика",
  },
};

registerDict(dict);
