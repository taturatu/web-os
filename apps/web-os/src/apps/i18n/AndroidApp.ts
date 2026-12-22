// Dictionary (scope: AndroidApp). Source strings are the ja UI
// strings used by AndroidMain.tsx.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
  "読み込み中…": {
    en: "Loading…",
    zh: "加载中…",
    ar: "جارٍ التحميل…",
    it: "Caricamento…",
    ru: "Загрузка…",
  },
  "Android は現在制限されています": {
    en: "Android is currently restricted",
    zh: "Android 目前受限",
    ar: "Android مقيد حاليًا",
    it: "Android è attualmente limitato",
    ru: "Android сейчас ограничен",
  },
  "制限を解除する": {
    en: "Unlock the restriction",
    zh: "解除限制",
    ar: "إلغاء القيد",
    it: "Sblocca la limitazione",
    ru: "Снять ограничение",
  },
  "外部サービス wasmdroid.dev を表示しています": {
    en: "Showing the external service wasmdroid.dev",
    zh: "正在显示外部服务 wasmdroid.dev",
    ar: "يتم عرض الخدمة الخارجية wasmdroid.dev",
    it: "Visualizzazione del servizio esterno wasmdroid.dev",
    ru: "Показана внешняя служба wasmdroid.dev",
  },
  "停止中": {
    en: "Stopped",
    zh: "已停止",
    ar: "متوقف",
    it: "Arrestato",
    ru: "Остановлено",
  },
  "再読み込み": {
    en: "Reload",
    zh: "重新加载",
    ar: "إعادة التحميل",
    it: "Ricarica",
    ru: "Перезагрузить",
  },
  "説明": {
    en: "About",
    zh: "说明",
    ar: "حول",
    it: "Info",
    ru: "Описание",
  },
  "新しいタブで開く": {
    en: "Open in a new tab",
    zh: "在新标签页中打开",
    ar: "فتح في علامة تبويب جديدة",
    it: "Apri in una nuova scheda",
    ru: "Открыть в новой вкладке",
  },
  "Android について": {
    en: "About Android",
    zh: "关于 Android",
    ar: "حول Android",
    it: "Informazioni su Android",
    ru: "Об Android",
  },
  "本物の Android 17（LineageOS 24）がブラウザの中でそのまま動きます。外部サービス wasmdroid.dev の画面をこのウィンドウに表示する仕組みで、Android 本体は端末上のブラウザの中で実行されます（クラウドのスマホではありません）。APK ファイルを Android の画面へドラッグ＆ドロップすると、そのままインストールして実行できます。": {
    en: "A real Android 17 (LineageOS 24) runs right inside your browser. This window shows the external service wasmdroid.dev, and Android itself executes in the browser on your device (it is not a cloud phone). Drag & drop an APK file onto the Android screen to install and run it.",
    zh: "真正的 Android 17（LineageOS 24）直接在浏览器中运行。此窗口显示外部服务 wasmdroid.dev，Android 本身在您设备上的浏览器中执行（不是云手机）。将 APK 文件拖放到 Android 屏幕上即可安装并运行。",
    ar: "يعمل Android 17 الحقيقي (LineageOS 24) داخل متصفحك مباشرة. تعرض هذه النافذة الخدمة الخارجية wasmdroid.dev، ويعمل Android نفسه في المتصفح على جهازك (ليس هاتفًا سحابيًا). اسحب ملف APK وأفلته على شاشة Android لتثبيته وتشغيله.",
    it: "Un vero Android 17 (LineageOS 24) gira direttamente nel tuo browser. Questa finestra mostra il servizio esterno wasmdroid.dev e Android stesso viene eseguito nel browser sul tuo dispositivo (non è un telefono cloud). Trascina un file APK sullo schermo Android per installarlo ed eseguirlo.",
    ru: "Настоящий Android 17 (LineageOS 24) работает прямо в вашем браузере. В этом окне показана внешняя служба wasmdroid.dev, а сам Android выполняется в браузере на вашем устройстве (это не облачный телефон). Перетащите файл APK на экран Android, чтобы установить и запустить его.",
  },
  "使う前に（大事な制限）": {
    en: "Before you start (important limits)",
    zh: "使用前（重要限制）",
    ar: "قبل أن تبدأ (حدود مهمة)",
    it: "Prima di iniziare (limiti importanti)",
    ru: "Перед началом (важные ограничения)",
  },
  "初回は約620MBをダウンロードします（提供元 wasmdroid.dev から）。2回目以降は端末内に保持されますが、この表示方法の都合で、ブラウザを再起動すると再ダウンロードになる場合があります。しっかり使いたいときは「新しいタブで開く」から直接開くのがおすすめです。": {
    en: "The first run downloads about 620 MB (from wasmdroid.dev). Later runs reuse what is stored on the device, but because of how this view embeds the service, restarting the browser may require downloading again. For heavier use, open it directly via “Open in a new tab”.",
    zh: "首次运行会下载约 620 MB（来自 wasmdroid.dev）。之后会复用设备上保存的数据，但由于此视图嵌入服务的方式，重启浏览器后可能需要重新下载。如需长期使用，建议通过“在新标签页中打开”直接打开。",
    ar: "يقوم التشغيل الأول بتنزيل حوالي 620 ميغابايت (من wasmdroid.dev). تستخدم مرات التشغيل اللاحقة ما هو مخزن على الجهاز، ولكن بسبب طريقة تضمين هذه الخدمة، قد تتطلب إعادة تشغيل المتصفح التنزيل مرة أخرى. للاستخدام المكثف، افتحه مباشرة عبر «فتح في علامة تبويب جديدة».",
    it: "Al primo avvio vengono scaricati circa 620 MB (da wasmdroid.dev). Gli avvii successivi riutilizzano i dati salvati sul dispositivo, ma a causa del modo in cui questa vista incorpora il servizio, riavviare il browser potrebbe richiedere un nuovo download. Per un uso intenso, aprilo direttamente con «Apri in una nuova scheda».",
    ru: "При первом запуске загружается около 620 МБ (с wasmdroid.dev). В дальнейшем используются данные, сохранённые на устройстве, но из-за способа встраивания службы перезапуск браузера может потребовать повторной загрузки. Для активного использования открывайте напрямую через «Открыть в новой вкладке».",
  },
  "タブのメモリを約3GB使います。メモリに余裕のある端末で使ってください。": {
    en: "The tab uses about 3 GB of memory. Use a device with plenty of free memory.",
    zh: "该标签页会使用约 3 GB 内存。请在内存充足的设备上使用。",
    ar: "تستخدم علامة التبويب حوالي 3 غيغابايت من الذاكرة. استخدم جهازًا به ذاكرة كافية.",
    it: "La scheda usa circa 3 GB di memoria. Usa un dispositivo con molta memoria libera.",
    ru: "Вкладка использует около 3 ГБ памяти. Используйте устройство с достаточным объёмом свободной памяти.",
  },
  "対応ブラウザは PC の Chrome / Edge と、Android の Chrome です。iPhone / iPad では動きません。": {
    en: "Supported browsers are Chrome / Edge on a computer and Chrome on Android. It does not run on iPhone / iPad.",
    zh: "支持的浏览器为电脑上的 Chrome / Edge 和 Android 上的 Chrome。iPhone / iPad 上无法运行。",
    ar: "المتصفحات المدعومة هي Chrome / Edge على الكمبيوتر وChrome على Android. لا يعمل على iPhone / iPad.",
    it: "I browser supportati sono Chrome / Edge su computer e Chrome su Android. Non funziona su iPhone / iPad.",
    ru: "Поддерживаются Chrome / Edge на компьютере и Chrome на Android. На iPhone / iPad не работает.",
  },
  "実行できるのは arm64 用の APK だけです。": {
    en: "Only arm64 APKs can run.",
    zh: "只能运行 arm64 的 APK。",
    ar: "يمكن تشغيل ملفات APK الخاصة بـ arm64 فقط.",
    it: "Possono essere eseguiti solo APK arm64.",
    ru: "Запускаются только APK для arm64.",
  },
  "Android の中からのインターネットは提供元のプロキシ経由です（Web のポートのみ・速度制限あり）。最初に提供元側の認証（CAPTCHA）が出ることがあります。": {
    en: "Internet access from inside Android goes through the provider's proxy (web ports only, speed-limited). A provider-side check (CAPTCHA) may appear first.",
    zh: "Android 内部的网络访问通过提供方的代理（仅 Web 端口，有速度限制）。最初可能会出现提供方的验证（CAPTCHA）。",
    ar: "يمر الوصول إلى الإنترنت من داخل Android عبر وكيل المزود (منافذ الويب فقط، وبسرعة محدودة). قد يظهر أولاً تحقق من جانب المزود (CAPTCHA).",
    it: "L'accesso a Internet dall'interno di Android passa attraverso il proxy del fornitore (solo porte web, velocità limitata). Potrebbe apparire prima un controllo del fornitore (CAPTCHA).",
    ru: "Доступ в интернет из Android идёт через прокси провайдера (только веб-порты, скорость ограничена). Сначала может появиться проверка провайдера (CAPTCHA).",
  },
  "このサービスは Web OS の外部のものです。提供元の都合で予告なく止まったり変わったりすることがあります。": {
    en: "This service is external to Web OS. The provider may stop or change it without notice.",
    zh: "此服务位于 Web OS 之外。提供方可能会在不通知的情况下停止或更改它。",
    ar: "هذه الخدمة خارجية عن Web OS. قد يقوم المزود بإيقافها أو تغييرها دون إشعار.",
    it: "Questo servizio è esterno a Web OS. Il fornitore potrebbe interromperlo o modificarlo senza preavviso.",
    ru: "Эта служба внешняя по отношению к Web OS. Провайдер может прекратить её работу или изменить её без уведомления.",
  },
  "Android を起動": {
    en: "Start Android",
    zh: "启动 Android",
    ar: "تشغيل Android",
    it: "Avvia Android",
    ru: "Запустить Android",
  },
  "wasmdroid はオープンソース（MIT ライセンス）のプロジェクトで、Linux カーネルを WebAssembly 化した unkernel の上で Android を動かしています。Android イメージには LineageOS と F-Droid のアプリが含まれ、それぞれのライセンスに従います。": {
    en: "wasmdroid is an open-source project (MIT license) that runs Android on unkernel, the Linux kernel compiled to WebAssembly. The Android image contains LineageOS and F-Droid apps, each under its own license.",
    zh: "wasmdroid 是一个开源项目（MIT 许可证），在 unkernel（编译为 WebAssembly 的 Linux 内核）上运行 Android。Android 镜像包含 LineageOS 和 F-Droid 应用，各自遵循其自己的许可证。",
    ar: "wasmdroid مشروع مفتوح المصدر (رخصة MIT) يشغّل Android على unkernel، وهو نواة Linux مجمّعة إلى WebAssembly. تحتوي صورة Android على LineageOS وتطبيقات F-Droid، وكل منها يخضع لرخصته الخاصة.",
    it: "wasmdroid è un progetto open source (licenza MIT) che esegue Android su unkernel, il kernel Linux compilato in WebAssembly. L'immagine Android contiene LineageOS e app F-Droid, ciascuna con la propria licenza.",
    ru: "wasmdroid — проект с открытым исходным кодом (лицензия MIT), запускающий Android на unkernel — ядре Linux, скомпилированном в WebAssembly. Образ Android содержит LineageOS и приложения F-Droid, каждое под своей лицензией.",
  },
};

registerDict(dict);
export default dict;
