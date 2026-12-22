// Dictionary (scope: LinuxApp).
// The v86-era auto-generated entries were removed on 2026-12-12:
// none of them were referenced by the unkernel UI anymore (Dillo /
// Openbox / snapshot-autosave strings from the old all-in-one app).
// What remains is the hand-added unkernel section below.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 // --- unkernel rewrite (2026-12-04, hand-added; dict regeneration may
 // overwrite — the Japanese source strings remain the fallback) ---
 "停止中": {
  "en": "Stopped",
  "zh": "已停止",
  "ar": "متوقف",
  "it": "Fermo",
  "ru": "Остановлено"
 },
 "実行中": {
  "en": "Running",
  "zh": "运行中",
  "ar": "قيد التشغيل",
  "it": "In esecuzione",
  "ru": "Работает"
 },
 "起動しています…": {
  "en": "Starting…",
  "zh": "正在启动…",
  "ar": "جارٍ البدء…",
  "it": "Avvio in corso…",
  "ru": "Запуск…"
 },
 "再起動": {
  "en": "Restart",
  "zh": "重启",
  "ar": "إعادة التشغيل",
  "it": "Riavvia",
  "ru": "Перезапуск"
 },
 "設定": {
  "en": "Settings",
  "zh": "设置",
  "ar": "الإعدادات",
  "it": "Impostazioni",
  "ru": "Настройки"
 },
 "Linux の設定": {
  "en": "Linux settings",
  "zh": "Linux 设置",
  "ar": "إعدادات Linux",
  "it": "Impostazioni Linux",
  "ru": "Настройки Linux"
 },
 "本物の Linux カーネル（unkernel）をブラウザの中で実行します。疑似シェルの「ターミナル」アプリとは別物で、apt / apk でパッケージを入れて本当に使えます。": {
  "en": "Runs a real Linux kernel (unkernel) inside your browser. Unlike the fake-shell Terminal app, this is a genuine system: install packages with apt / apk and really use them.",
  "zh": "在浏览器中运行真正的 Linux 内核（unkernel）。与伪 shell 的“终端”应用不同，这是真实的系统：可用 apt / apk 安装软件包并实际使用。",
  "ar": "يشغّل نواة Linux حقيقية (unkernel) داخل المتصفح. بخلاف تطبيق الطرفية ذي الغلاف الوهمي، هذا نظام حقيقي: ثبّت الحزم بـ apt / apk واستخدمها فعليًا.",
  "it": "Esegue un vero kernel Linux (unkernel) nel browser. A differenza dell'app Terminale con shell simulata, questo è un sistema reale: installa pacchetti con apt / apk e usali davvero.",
  "ru": "Запускает настоящее ядро Linux (unkernel) в браузере. В отличие от приложения «Терминал» с псевдооболочкой, это настоящая система: устанавливайте пакеты через apt / apk и пользуйтесь ими."
 },
 "ディストリビューション": {
  "en": "Distribution",
  "zh": "发行版",
  "ar": "التوزيعة",
  "it": "Distribuzione",
  "ru": "Дистрибутив"
 },
 "Debian 13": {
  "en": "Debian 13",
  "zh": "Debian 13",
  "ar": "Debian 13",
  "it": "Debian 13",
  "ru": "Debian 13"
 },
 "Alpine Linux（軽量）": {
  "en": "Alpine Linux (lightweight)",
  "zh": "Alpine Linux（轻量）",
  "ar": "Alpine Linux (خفيف)",
  "it": "Alpine Linux (leggero)",
  "ru": "Alpine Linux (лёгкий)"
 },
 "apt が使えてパッケージが豊富な標準版です。初回のみ約78MBをダウンロードします（ダウンロード後は端末内に保持され、次回からは速く起動します）。": {
  "en": "The standard edition: apt with the full Debian package archive. The first boot downloads about 78 MB once (kept on your device afterwards, so later boots are fast).",
  "zh": "标准版：可使用 apt 和完整的 Debian 软件包库。首次启动时仅需下载约 78 MB（之后保留在设备中，后续启动更快）。",
  "ar": "الإصدار القياسي: apt مع أرشيف حزم Debian الكامل. يقوم أول إقلاع بتنزيل نحو 78 ميغابايت مرة واحدة فقط (تبقى على جهازك بعدها، فتصبح الإقلاعات التالية أسرع).",
  "it": "L'edizione standard: apt con l'intero archivio di pacchetti Debian. Il primo avvio scarica circa 78 MB una sola volta (restano sul dispositivo, quindi gli avvii successivi sono rapidi).",
  "ru": "Стандартный вариант: apt и полный архив пакетов Debian. При первом запуске один раз загружается около 78 МБ (затем данные хранятся на устройстве, и последующие запуски быстрее)."
 },
 "約4MBと小さく起動が速い軽量版です。パッケージ管理は apk です。": {
  "en": "A lightweight edition of only about 4 MB that boots fast. Packages are managed with apk.",
  "zh": "轻量版，仅约 4 MB，启动快。软件包使用 apk 管理。",
  "ar": "إصدار خفيف بحجم نحو 4 ميغابايت فقط ويقلع بسرعة. تُدار الحزم بـ apk.",
  "it": "Un'edizione leggera di soli 4 MB circa, con avvio rapido. I pacchetti si gestiscono con apk.",
  "ru": "Лёгкий вариант размером всего около 4 МБ с быстрой загрузкой. Пакеты управляются через apk."
 },
 "既定": {
  "en": "Default",
  "zh": "默认",
  "ar": "الافتراضي",
  "it": "Predefinita",
  "ru": "По умолчанию"
 },
 "メモリ": {
  "en": "Memory",
  "zh": "内存",
  "ar": "الذاكرة",
  "it": "Memoria",
  "ru": "Память"
 },
 "ネットワークを使う（Wisp 経由）": {
  "en": "Use the network (via Wisp)",
  "zh": "使用网络（经 Wisp）",
  "ar": "استخدام الشبكة (عبر Wisp)",
  "it": "Usa la rete (via Wisp)",
  "ru": "Использовать сеть (через Wisp)"
 },
 "保存用ディスク": {
  "en": "Persistent disk",
  "zh": "持久磁盘",
  "ar": "القرص الدائم",
  "it": "Disco persistente",
  "ru": "Постоянный диск"
 },
 "入れたパッケージや作ったファイルは端末内の保存用ディスクに残り、再起動しても消えません。ディストリビューションを切り替えても、もう一方のデータは残ります。": {
  "en": "Installed packages and files you create stay on the on-device persistent disk and survive restarts. Switching distributions keeps the other one's data, too.",
  "zh": "安装的软件包和创建的文件会保留在设备内的持久磁盘上，重启也不会消失。切换发行版时，另一个发行版的数据也会保留。",
  "ar": "تبقى الحزم المثبتة والملفات التي تنشئها على القرص الدائم داخل الجهاز وتنجو من إعادة التشغيل. وتبديل التوزيعات يحتفظ أيضًا ببيانات التوزيعة الأخرى.",
  "it": "I pacchetti installati e i file creati restano sul disco persistente del dispositivo e sopravvivono ai riavvii. Anche cambiando distribuzione, i dati dell'altra restano.",
  "ru": "Установленные пакеты и созданные файлы остаются на постоянном диске устройства и не пропадают после перезапуска. При смене дистрибутива данные другого также сохраняются."
 },
 "本当に初期化しますか？ 入れたパッケージやファイルはすべて消えます。": {
  "en": "Really reset it? All installed packages and files will be erased.",
  "zh": "确定要重置吗？所有已安装的软件包和文件都将被删除。",
  "ar": "هل تريد إعادة التعيين حقًا؟ ستُمحى جميع الحزم والملفات المثبتة.",
  "it": "Reinizializzare davvero? Tutti i pacchetti e i file installati saranno cancellati.",
  "ru": "Действительно сбросить? Все установленные пакеты и файлы будут удалены."
 },
 "初期化する": {
  "en": "Reset",
  "zh": "重置",
  "ar": "إعادة تعيين",
  "it": "Reinizializza",
  "ru": "Сбросить"
 },
 "やめる": {
  "en": "Cancel",
  "zh": "取消",
  "ar": "إلغاء",
  "it": "Annulla",
  "ru": "Отмена"
 },
 "保存用ディスクを初期化": {
  "en": "Reset the persistent disk",
  "zh": "重置持久磁盘",
  "ar": "إعادة تعيين القرص الدائم",
  "it": "Reinizializza il disco persistente",
  "ru": "Сбросить постоянный диск"
 },
 "初期化しました": {
  "en": "Reset done",
  "zh": "已重置",
  "ar": "تمت إعادة التعيين",
  "it": "Reinizializzazione completata",
  "ru": "Сброс выполнен"
 },
 "Linux を起動": {
  "en": "Start Linux",
  "zh": "启动 Linux",
  "ar": "بدء Linux",
  "it": "Avvia Linux",
  "ru": "Запустить Linux"
 },
 "パッケージ操作を高速化する（eatmydata）": {
  "en": "Speed up package operations (eatmydata)",
  "zh": "加快软件包操作（eatmydata）",
  "ar": "تسريع عمليات الحزم (eatmydata)",
  "it": "Velocizza le operazioni sui pacchetti (eatmydata)",
  "ru": "Ускорять операции с пакетами (eatmydata)"
 },
 "apt のディスク同期待ち（fsync）を無効化して、パッケージのインストールを速くします。対象はデスクトップの初回セットアップと、ターミナルで実行する apt / apt-get / dpkg です（通常のアプリやファイルの動作には影響しません）。代わりに、インストールの最中にブラウザが落ちたり端末が止まったりすると、パッケージ管理の状態が壊れる可能性があります。壊れた場合も、再起動時の自動修復で直ることがほとんどです。": {
  "en": "Disables apt's disk-sync waits (fsync) so packages install faster. It applies to the desktop's first-time setup and to apt / apt-get / dpkg run in the terminal (normal apps and files are unaffected). In exchange, if the browser crashes or the device stops mid-install, the package manager's state can be left broken. In most cases the automatic repair on the next boot fixes that.",
  "zh": "禁用 apt 的磁盘同步等待（fsync），让软件包安装更快。适用于桌面环境的首次设置以及在终端中运行的 apt / apt-get / dpkg（不影响普通应用和文件）。代价是：如果安装过程中浏览器崩溃或设备停止，软件包管理器的状态可能会损坏。大多数情况下，下次启动时的自动修复可以修复。",
  "ar": "يعطّل انتظار مزامنة القرص (fsync) في apt حتى تُثبَّت الحزم بسرعة أكبر. ينطبق على الإعداد الأول لسطح المكتب وعلى apt / apt-get / dpkg في الطرفية (لا يؤثر في التطبيقات والملفات العادية). في المقابل، إذا تعطّل المتصفح أو توقف الجهاز أثناء التثبيت، فقد تتلف حالة مدير الحزم. في أغلب الحالات يصلحها الإصلاح التلقائي عند بدء التشغيل التالي.",
  "it": "Disattiva le attese di sincronizzazione su disco (fsync) di apt, così i pacchetti si installano più velocemente. Vale per la configurazione iniziale del desktop e per apt / apt-get / dpkg nel terminale (app e file normali non sono interessati). In cambio, se il browser si chiude o il dispositivo si ferma durante un'installazione, lo stato del gestore pacchetti può restare danneggiato. Nella maggior parte dei casi la riparazione automatica al riavvio successivo lo sistema.",
  "ru": "Отключает ожидания синхронизации с диском (fsync) у apt, чтобы пакеты устанавливались быстрее. Действует на первоначальную настройку рабочего стола и на apt / apt-get / dpkg в терминале (обычные приложения и файлы не затрагиваются). Взамен, если браузер аварийно закроется или устройство остановится во время установки, состояние менеджера пакетов может оказаться повреждённым. В большинстве случаев автоматическое восстановление при следующей загрузке это исправляет."
 },
 "unkernel（JavaScript SDK は MIT ライセンス）と Linux カーネル（GPL-2.0）を WebAssembly で実行しています。ライセンス全文はホストページの /linux/licenses/ にあります。対応ブラウザ: Chrome / Edge 137以降、Firefox 153以降、Safari 27以降。": {
  "en": "Runs unkernel (JavaScript SDK under the MIT license) and the Linux kernel (GPL-2.0) compiled to WebAssembly. Full license texts are at /linux/licenses/ on the host page. Supported browsers: Chrome / Edge 137+, Firefox 153+, Safari 27+.",
  "zh": "通过 WebAssembly 运行 unkernel（JavaScript SDK 采用 MIT 许可证）和 Linux 内核（GPL-2.0）。完整许可证文本位于主机页面的 /linux/licenses/。支持的浏览器：Chrome / Edge 137 以上、Firefox 153 以上、Safari 27 以上。",
  "ar": "يشغّل unkernel (حزمة JavaScript بترخيص MIT) ونواة Linux (GPL-2.0) مُجمّعة إلى WebAssembly. نصوص التراخيص الكاملة موجودة في /linux/licenses/ على صفحة المضيف. المتصفحات المدعومة: Chrome / Edge 137+ وFirefox 153+ وSafari 27+.",
  "it": "Esegue unkernel (SDK JavaScript con licenza MIT) e il kernel Linux (GPL-2.0) compilati in WebAssembly. I testi completi delle licenze sono in /linux/licenses/ sulla pagina host. Browser supportati: Chrome / Edge 137+, Firefox 153+, Safari 27+.",
  "ru": "Запускает unkernel (JavaScript SDK под лицензией MIT) и ядро Linux (GPL-2.0), скомпилированные в WebAssembly. Полные тексты лицензий находятся в /linux/licenses/ на странице хоста. Поддерживаемые браузеры: Chrome / Edge 137+, Firefox 153+, Safari 27+."
 },
 "セットアップのログ": {
  "en": "Setup log",
  "zh": "安装日志",
  "ar": "سجل الإعداد",
  "it": "Registro dell'installazione",
  "ru": "Журнал установки"
 },
 "閉じる": {
  "en": "Close",
  "zh": "关闭",
  "ar": "إغلاق",
  "it": "Chiudi",
  "ru": "Закрыть"
 },
 "開く": {
  "en": "Open",
  "zh": "打开",
  "ar": "فتح",
  "it": "Apri",
  "ru": "Открыть"
 },
 "CPU コア": {
  "en": "CPU cores",
  "zh": "CPU 核心",
  "ar": "أنوية المعالج",
  "it": "Core CPU",
  "ru": "Ядра CPU"
 },
 "2以上でマルチコア起動（対応しない環境では自動で通常起動になります）": {
  "en": "2 or more boots multicore (environments without support fall back to a normal boot automatically)",
  "zh": "2 个以上时以多核启动（不支持的环境会自动改为普通启动）",
  "ar": "القيم 2 أو أكثر تقلع بأنوية متعددة (البيئات غير الداعمة تعود تلقائيًا إلى الإقلاع العادي)",
  "it": "Con 2 o più l'avvio è multicore (gli ambienti senza supporto tornano automaticamente all'avvio normale)",
  "ru": "При 2 и более — многоядерная загрузка (в неподдерживаемых средах автоматически выполняется обычная загрузка)"
 },
 "デスクトップ": {
  "en": "Desktop",
  "zh": "桌面",
  "ar": "سطح المكتب",
  "it": "Desktop",
  "ru": "Рабочий стол"
 },
 "ターミナル": {
  "en": "Terminal",
  "zh": "终端",
  "ar": "الطرفية",
  "it": "Terminale",
  "ru": "Терминал"
 },
 "デスクトップを使う（Ubuntu 風 GNOME）": {
  "en": "Use the desktop (Ubuntu-style GNOME)",
  "zh": "使用桌面（Ubuntu 风格 GNOME）",
  "ar": "استخدام سطح المكتب (GNOME بنمط Ubuntu)",
  "it": "Usa il desktop (GNOME in stile Ubuntu)",
  "ru": "Использовать рабочий стол (GNOME в стиле Ubuntu)"
 },
 "Debian の GNOME デスクトップを土台に、Ubuntu のテーマ（Yaru）・フォント・左側ドックで Ubuntu Desktop の見た目と操作感に寄せたものです。Ubuntu 純正パッケージ（ubuntu-desktop 本体）は Debian には無いので、そのものではありません。": {
  "en": "Built on Debian's GNOME desktop, themed to look and feel like Ubuntu Desktop with the Yaru theme, Ubuntu fonts and a left-side dock. Ubuntu's own packages (the ubuntu-desktop metapackage itself) do not exist on Debian, so this is not the real thing.",
  "zh": "以 Debian 的 GNOME 桌面为基础，使用 Yaru 主题、Ubuntu 字体和左侧 Dock，尽量还原 Ubuntu Desktop 的外观和操作感。Ubuntu 原生软件包（ubuntu-desktop 本体）在 Debian 上不存在，因此这并非原版。",
  "ar": "مبني على سطح مكتب GNOME في Debian، ومصمم ليبدو ويعمل مثل Ubuntu Desktop بثيم Yaru وخطوط Ubuntu ورصيف على اليسار. حزم Ubuntu الأصلية (حزمة ubuntu-desktop نفسها) غير موجودة في Debian، لذا فهو ليس الأصل.",
  "it": "Basato sul desktop GNOME di Debian, con tema Yaru, font Ubuntu e dock a sinistra per avvicinarsi all'aspetto e all'uso di Ubuntu Desktop. I pacchetti originali Ubuntu (il metapacchetto ubuntu-desktop) non esistono su Debian, quindi non è l'originale.",
  "ru": "Построено на рабочем столе GNOME из Debian и оформлено под Ubuntu Desktop: тема Yaru, шрифты Ubuntu и док слева. Собственных пакетов Ubuntu (самого метапакета ubuntu-desktop) в Debian нет, поэтому это не оригинал."
 },
 "初回だけセットアップが必要です：約570パッケージ（数百MB）をダウンロードして入れるため、回線と端末の速さによっては30分〜数時間かかります。ネットワーク必須です。入れた後は保存用ディスクに残り、次回からはそのまま起動します。メモリは 2048MB 推奨です。": {
  "en": "The first run needs a setup: about 570 packages (several hundred MB) are downloaded and installed, which can take from 30 minutes to a few hours depending on your connection and device. A network connection is required. Once installed, everything stays on the persistent disk and later boots start right away. 2048 MB of memory is recommended.",
  "zh": "首次需要进行设置：将下载并安装约 570 个软件包（数百 MB），根据网络和设备速度可能需要 30 分钟到数小时。必须联网。安装后会保留在持久磁盘中，之后可直接启动。推荐 2048 MB 内存。",
  "ar": "يحتاج التشغيل الأول إلى إعداد: يتم تنزيل نحو 570 حزمة (مئات الميغابايتات) وتثبيتها، وقد يستغرق ذلك من 30 دقيقة إلى بضع ساعات حسب الاتصال والجهاز. الاتصال بالشبكة مطلوب. بعد التثبيت يبقى كل شيء على القرص الدائم وتبدأ الإقلاعات التالية مباشرة. يُنصح بذاكرة 2048 MB.",
  "it": "Al primo avvio serve una configurazione: vengono scaricati e installati circa 570 pacchetti (alcune centinaia di MB), che possono richiedere da 30 minuti ad alcune ore a seconda della connessione e del dispositivo. La rete è obbligatoria. Dopo l'installazione tutto resta sul disco persistente e gli avvii successivi partono subito. Sono consigliati 2048 MB di memoria.",
  "ru": "При первом запуске нужна настройка: загружается и устанавливается около 570 пакетов (несколько сотен МБ), что может занять от 30 минут до нескольких часов в зависимости от сети и устройства. Сеть обязательна. После установки всё остаётся на постоянном диске, и последующие запуски происходят сразу. Рекомендуется 2048 МБ памяти."
 },
 "Linux は現在制限されています": {
  "en": "Linux is currently restricted",
  "zh": "Linux 当前受限",
  "ar": "Linux مقيد حاليًا",
  "it": "Linux è attualmente limitato",
  "ru": "Linux сейчас ограничен"
 },
 "2コア以上は仕様上、起動から約30分で新規ネット接続ができなくなります（長時間の作業は1コア推奨）": {
  "en": "With 2 or more cores, new network connections stop working about 30 minutes after boot by design (1 core is recommended for long sessions)",
  "zh": "使用 2 个以上核心时，由于规格限制，启动约 30 分钟后将无法建立新的网络连接（长时间作业推荐 1 个核心）",
  "ar": "مع نواتين أو أكثر، تتوقف الاتصالات الشبكية الجديدة بعد نحو 30 دقيقة من الإقلاع بحكم التصميم (يُنصح بنواة واحدة للجلسات الطويلة)",
  "it": "Con 2 o più core, le nuove connessioni di rete smettono di funzionare circa 30 minuti dopo l'avvio per design (per le sessioni lunghe è consigliato 1 core)",
  "ru": "При 2 ядрах и более новые сетевые подключения перестают работать примерно через 30 минут после загрузки — так устроено (для долгой работы рекомендуется 1 ядро)"
 },
 "お使いの端末のメモリは約 {gb} GB です。Linux のメモリは {rec} MB 以下が推奨です": {
  "en": "Your device has about {gb} GB of memory. For Linux, {rec} MB or less is recommended",
  "zh": "您的设备内存约为 {gb} GB。Linux 内存推荐 {rec} MB 以下",
  "ar": "ذاكرة جهازك نحو {gb} GB. بالنسبة إلى Linux يُنصح بـ {rec} MB أو أقل",
  "it": "Il tuo dispositivo ha circa {gb} GB di memoria. Per Linux sono consigliati {rec} MB o meno",
  "ru": "В вашем устройстве около {gb} ГБ памяти. Для Linux рекомендуется не более {rec} МБ"
 },
 "あと約5分でネット接続の有効期限が切れます（再起動で更新）": {
  "en": "Network access expires in about 5 minutes (restart to renew)",
  "zh": "网络连接将在约 5 分钟后到期（重启可更新）",
  "ar": "تنتهي صلاحية الاتصال بالشبكة بعد نحو 5 دقائق (أعد التشغيل للتجديد)",
  "it": "L'accesso di rete scade tra circa 5 minuti (riavvia per rinnovarlo)",
  "ru": "Доступ в сеть истечёт примерно через 5 минут (перезапуск обновит его)"
 },
 // --- Wave 3 additions (resolution / fullscreen / backup / D&D /
 // keybar), registered 2026-12-13 after review #5 pointed out they
 // were missing and non-Japanese locales fell back to Japanese ---
 "解像度": {
  "en": "Resolution",
  "zh": "分辨率",
  "ar": "الدقة",
  "it": "Risoluzione",
  "ru": "Разрешение"
 },
 "解像度（デスクトップ）": {
  "en": "Resolution (desktop)",
  "zh": "分辨率（桌面）",
  "ar": "الدقة (سطح المكتب)",
  "it": "Risoluzione (desktop)",
  "ru": "Разрешение (рабочий стол)"
 },
 "ゲスト画面の実解像度です（表示の拡大縮小ではありません）": {
  "en": "This is the guest display's real resolution (not a display zoom)",
  "zh": "这是来宾屏幕的实际分辨率（不是显示缩放）",
  "ar": "هذه هي الدقة الفعلية لشاشة الضيف (وليست تكبيرًا للعرض)",
  "it": "Questa è la risoluzione reale dello schermo guest (non uno zoom del display)",
  "ru": "Это реальное разрешение экрана гостя (не масштаб отображения)"
 },
 "デスクトップの実解像度です。表示中に変えた場合は次回のデスクトップ起動から反映されます": {
  "en": "This is the desktop's real resolution. Changes made while it is running take effect the next time the desktop starts.",
  "zh": "这是桌面的实际分辨率。运行中更改时，将在下次启动桌面时生效。",
  "ar": "هذه هي الدقة الفعلية لسطح المكتب. تسري التغييرات التي تُجرى أثناء التشغيل عند بدء تشغيل سطح المكتب في المرة القادمة.",
  "it": "Questa è la risoluzione reale del desktop. Le modifiche apportate durante l'esecuzione avranno effetto al prossimo avvio del desktop.",
  "ru": "Это реальное разрешение рабочего стола. Изменения, внесённые во время работы, вступят в силу при следующем запуске рабочего стола."
 },
 "全画面": {
  "en": "Fullscreen",
  "zh": "全屏",
  "ar": "ملء الشاشة",
  "it": "Schermo intero",
  "ru": "Полный экран"
 },
 "ディスクをバックアップ": {
  "en": "Back up the disk",
  "zh": "备份磁盘",
  "ar": "نسخ القرص احتياطيًا",
  "it": "Backup del disco",
  "ru": "Создать резервную копию диска"
 },
 "バックアップから復元": {
  "en": "Restore from a backup",
  "zh": "从备份恢复",
  "ar": "الاستعادة من نسخة احتياطية",
  "it": "Ripristina da un backup",
  "ru": "Восстановить из резервной копии"
 },
 "ファイルを選んで復元": {
  "en": "Choose a file to restore",
  "zh": "选择要恢复的文件",
  "ar": "اختر ملفًا للاستعادة",
  "it": "Scegli un file da ripristinare",
  "ru": "Выбрать файл для восстановления"
 },
 "復元すると今の保存用ディスクはバックアップの内容に置き換わり、Linux は停止します。": {
  "en": "Restoring replaces the current data disk with the backup's contents, and Linux will stop.",
  "zh": "恢复后，当前数据磁盘将被备份内容替换，Linux 将停止。",
  "ar": "تؤدي الاستعادة إلى استبدال قرص البيانات الحالي بمحتويات النسخة الاحتياطية، وسيتوقف Linux.",
  "it": "Il ripristino sostituisce il disco dati attuale con il contenuto del backup e Linux verrà arrestato.",
  "ru": "При восстановлении текущий диск данных будет заменён содержимым резервной копии, а Linux остановится."
 },
 "保存用ディスクを復元しています…": {
  "en": "Restoring the data disk…",
  "zh": "正在恢复数据磁盘…",
  "ar": "جارٍ استعادة قرص البيانات…",
  "it": "Ripristino del disco dati…",
  "ru": "Восстановление диска данных…"
 },
 "バックアップファイルを読み込めませんでした": {
  "en": "Could not read the backup file",
  "zh": "无法读取备份文件",
  "ar": "تعذّرت قراءة ملف النسخة الاحتياطية",
  "it": "Impossibile leggere il file di backup",
  "ru": "Не удалось прочитать файл резервной копии"
 },
 "パッケージ一覧を書き出し": {
  "en": "Export the package list",
  "zh": "导出软件包列表",
  "ar": "تصدير قائمة الحزم",
  "it": "Esporta l'elenco dei pacchetti",
  "ru": "Экспортировать список пакетов"
 },
 "ドロップでゲストの /home/user/Downloads へ転送（1ファイル上限 32 MB）": {
  "en": "Drop to transfer to the guest's /home/user/Downloads (max 32 MB per file)",
  "zh": "拖放到此处即可传输到来宾的 /home/user/Downloads（单个文件上限 32 MB）",
  "ar": "أفلت للنقل إلى /home/user/Downloads لدى الضيف (بحد أقصى 32 MB لكل ملف)",
  "it": "Trascina per trasferire in /home/user/Downloads del guest (massimo 32 MB per file)",
  "ru": "Перетащите, чтобы передать в /home/user/Downloads гостя (не более 32 МБ на файл)"
 },
 "ファイルはこの画面へのドラッグ＆ドロップでゲストの Downloads へ送れます。ゲストから取り出す場合はディスクのバックアップを使ってください。": {
  "en": "Drag and drop files onto this screen to send them to the guest's Downloads. To take files out of the guest, use a disk backup.",
  "zh": "将文件拖放到此屏幕即可发送到来宾的 Downloads。从来宾中取出文件时，请使用磁盘备份。",
  "ar": "اسحب الملفات وأفلتها على هذه الشاشة لإرسالها إلى Downloads لدى الضيف. ولإخراج الملفات من الضيف، استخدم النسخ الاحتياطي للقرص.",
  "it": "Trascina i file su questa schermata per inviarli ai Downloads del guest. Per estrarre file dal guest, usa un backup del disco.",
  "ru": "Перетащите файлы на этот экран, чтобы отправить их в Downloads гостя. Чтобы забрать файлы из гостя, используйте резервную копию диска."
 },
 "「{name}」が大きすぎます（1ファイル上限 32 MB）": {
  "en": "\u201c{name}\u201d is too large (max 32 MB per file)",
  "zh": "\u201c{name}\u201d太大（单个文件上限 32 MB）",
  "ar": "\"{name}\" كبير جدًا (الحد الأقصى 32 MB لكل ملف)",
  "it": "\u201c{name}\u201d è troppo grande (massimo 32 MB per file)",
  "ru": "«{name}» слишком большой (не более 32 МБ на файл)"
 },
 "「{name}」を読み込めませんでした": {
  "en": "Could not read \u201c{name}\u201d",
  "zh": "无法读取\u201c{name}\u201d",
  "ar": "تعذّرت قراءة \"{name}\"",
  "it": "Impossibile leggere \u201c{name}\u201d",
  "ru": "Не удалось прочитать «{name}»"
 },
 "「{name}」を転送しています…": {
  "en": "Transferring \u201c{name}\u201d…",
  "zh": "正在传输\u201c{name}\u201d…",
  "ar": "جارٍ نقل \"{name}\"…",
  "it": "Trasferimento di \u201c{name}\u201d…",
  "ru": "Передача «{name}»…"
 },
 "貼り付け": {
  "en": "Paste",
  "zh": "粘贴",
  "ar": "لصق",
  "it": "Incolla",
  "ru": "Вставить"
 },
 "クリップボードが空です": {
  "en": "The clipboard is empty",
  "zh": "剪贴板为空",
  "ar": "الحافظة فارغة",
  "it": "Gli appunti sono vuoti",
  "ru": "Буфер обмена пуст"
 },
 "クリップボードを読めませんでした（ブラウザの許可が必要です）": {
  "en": "Could not read the clipboard (browser permission is required)",
  "zh": "无法读取剪贴板（需要浏览器权限）",
  "ar": "تعذّرت قراءة الحافظة (يلزم إذن المتصفح)",
  "it": "Impossibile leggere gli appunti (è richiesto il permesso del browser)",
  "ru": "Не удалось прочитать буфер обмена (требуется разрешение браузера)"
 },
 // --- OOM guard (Wave 7) ---
 "端末のメモリ不足で、Linux やブラウザが強制終了するおそれがあります": {
  "en": "This device is low on memory, and Linux or the browser may be force-closed",
  "zh": "此设备内存不足，Linux 或浏览器可能会被强制关闭",
  "ar": "ذاكرة هذا الجهاز منخفضة، وقد يُغلق Linux أو المتصفح قسرًا",
  "it": "Questo dispositivo ha poca memoria e Linux o il browser potrebbero essere chiusi forzatamente",
  "ru": "На этом устройстве мало памяти, и Linux или браузер могут быть принудительно закрыты"
 },
 "推奨値で起動": {
  "en": "Boot with recommended values",
  "zh": "使用推荐值启动",
  "ar": "البدء بالقيم الموصى بها",
  "it": "Avvia con i valori consigliati",
  "ru": "Запуск с рекомендуемыми значениями"
 },
 "そのまま起動": {
  "en": "Boot anyway",
  "zh": "仍然启动",
  "ar": "البدء على أي حال",
  "it": "Avvia comunque",
  "ru": "Запустить всё равно"
 },
 // --- wland launcher (Wave 2.5) ---
 "アプリ": {
  "en": "Apps",
  "zh": "应用",
  "ar": "التطبيقات",
  "it": "App",
  "ru": "Приложения"
 },
 "アプリ単体起動": {
  "en": "Launch a single app",
  "zh": "单独启动应用",
  "ar": "تشغيل تطبيق واحد",
  "it": "Avvia una singola app",
  "ru": "Запуск отдельного приложения"
 },
 "Wayland アプリをこの画面の中にウィンドウとして開きます（未導入のアプリは初回にインストールします）": {
  "en": "Opens Wayland apps as windows inside this screen (apps that are not installed yet are installed on first use)",
  "zh": "将 Wayland 应用在此屏幕中以窗口形式打开（尚未安装的应用将在首次使用时安装）",
  "ar": "يفتح تطبيقات Wayland كنوافذ داخل هذه الشاشة (تُثبَّت التطبيقات غير المثبتة عند أول استخدام)",
  "it": "Apre le app Wayland come finestre all'interno di questa schermata (le app non ancora installate vengono installate al primo uso)",
  "ru": "Открывает приложения Wayland окнами внутри этого экрана (отсутствующие приложения устанавливаются при первом использовании)"
 }
};

registerDict(dict);
export default dict;
