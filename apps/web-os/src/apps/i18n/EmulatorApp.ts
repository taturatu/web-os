// Dictionary (scope: EmulatorApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "レトロゲーム": {
  "en": "Retro Games",
  "zh": "复古游戏",
  "ar": "ألعاب كلاسيكية",
  "it": "Giochi retrò",
  "ru": "Ретро-игры"
 },
 "自分の NES ROM（.nes）を読み込んで遊べます。ROM は同梱していません。": {
  "en": "Load your own NES ROM (.nes) and play. No ROMs are included.",
  "zh": "可以加载你自己的 NES ROM（.nes）游玩。本应用不附带任何 ROM。",
  "ar": "حمّل ملف ROM الخاص بك لجهاز NES بصيغة (.nes) والعب. لا تتضمن اللعبة أي ملفات ROM.",
  "it": "Carica la tua ROM NES (.nes) e gioca. Nessuna ROM è inclusa.",
  "ru": "Загрузите собственный ROM NES (.nes) и играйте. ROM-файлы в комплект не входят."
 },
 "ROM データはこの端末の外に送られません。読み込みも再生も、すべてこのブラウザの中で完結します。": {
  "en": "ROM data never leaves this device. Loading and playing happen entirely inside this browser.",
  "zh": "ROM 数据不会发送到此设备之外。加载和游玩全部在本浏览器内完成。",
  "ar": "بيانات ROM لا تغادر هذا الجهاز أبدًا. يتم التحميل واللعب بالكامل داخل هذا المتصفح.",
  "it": "I dati della ROM non lasciano mai questo dispositivo. Caricamento e gioco avvengono interamente in questo browser.",
  "ru": "Данные ROM никогда не покидают это устройство. Загрузка и игра происходят полностью внутри этого браузера."
 },
 "ROM ファイルを選ぶ": {
  "en": "Choose a ROM file",
  "zh": "选择 ROM 文件",
  "ar": "اختر ملف ROM",
  "it": "Scegli un file ROM",
  "ru": "Выбрать файл ROM"
 },
 "ここに .nes ファイルをドロップしても読み込めます": {
  "en": "You can also drop a .nes file here to load it",
  "zh": "也可以将 .nes 文件拖放到这里加载",
  "ar": "يمكنك أيضًا إسقاط ملف .nes هنا لتحميله",
  "it": "Puoi anche trascinare qui un file .nes per caricarlo",
  "ru": "Файл .nes можно также перетащить сюда для загрузки"
 },
 "読み込み中…": {
  "en": "Loading…",
  "zh": "加载中…",
  "ar": "جارٍ التحميل…",
  "it": "Caricamento…",
  "ru": "Загрузка…"
 },
 "{name} を読み込みました（{size}）": {
  "en": "Loaded {name} ({size})",
  "zh": "已加载 {name}（{size}）",
  "ar": "تم تحميل {name} ({size})",
  "it": "Caricato {name} ({size})",
  "ru": "Загружено: {name} ({size})"
 },
 "ROM の読み込みに失敗しました。対応形式は .nes（iNES）です。": {
  "en": "Failed to load the ROM. The supported format is .nes (iNES).",
  "zh": "ROM 加载失败。支持的格式为 .nes（iNES）。",
  "ar": "فشل تحميل ROM. الصيغة المدعومة هي .nes (iNES).",
  "it": "Caricamento della ROM non riuscito. Il formato supportato è .nes (iNES).",
  "ru": "Не удалось загрузить ROM. Поддерживается формат .nes (iNES)."
 },
 "ファイルサイズが大きすぎます（上限 16MB）": {
  "en": "The file is too large (limit: 16 MB)",
  "zh": "文件过大（上限 16 MB）",
  "ar": "الملف كبير جدًا (الحد: 16 ميغابايت)",
  "it": "Il file è troppo grande (limite: 16 MB)",
  "ru": "Файл слишком большой (лимит: 16 МБ)"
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
 "リセット": {
  "en": "Reset",
  "zh": "重置",
  "ar": "إعادة تعيين",
  "it": "Riavvia",
  "ru": "Сброс"
 },
 "再生中": {
  "en": "Playing",
  "zh": "运行中",
  "ar": "قيد التشغيل",
  "it": "In gioco",
  "ru": "Идёт игра"
 },
 "停止中": {
  "en": "Paused",
  "zh": "已暂停",
  "ar": "متوقف مؤقتًا",
  "it": "In pausa",
  "ru": "На паузе"
 },
 "まず ROM ファイルを選んでください": {
  "en": "Choose a ROM file first",
  "zh": "请先选择 ROM 文件",
  "ar": "اختر ملف ROM أولًا",
  "it": "Scegli prima un file ROM",
  "ru": "Сначала выберите файл ROM"
 },
 "画面の大きさ": {
  "en": "Screen size",
  "zh": "画面大小",
  "ar": "حجم الشاشة",
  "it": "Dimensione schermo",
  "ru": "Размер экрана"
 },
 "{n}倍": {
  "en": "{n}×",
  "zh": "{n} 倍",
  "ar": "{n}×",
  "it": "{n}×",
  "ru": "{n}×"
 },
 "音量": {
  "en": "Volume",
  "zh": "音量",
  "ar": "مستوى الصوت",
  "it": "Volume",
  "ru": "Громкость"
 },
 "ミュート": {
  "en": "Mute",
  "zh": "静音",
  "ar": "كتم الصوت",
  "it": "Silenzia",
  "ru": "Выключить звук"
 },
 "ミュート解除": {
  "en": "Unmute",
  "zh": "取消静音",
  "ar": "إلغاء الكتم",
  "it": "Riattiva audio",
  "ru": "Включить звук"
 },
 "セーブステート": {
  "en": "Save states",
  "zh": "即时存档",
  "ar": "حالات الحفظ",
  "it": "Stati di salvataggio",
  "ru": "Сохранения состояния"
 },
 "ステートを保存": {
  "en": "Save state",
  "zh": "保存状态",
  "ar": "حفظ الحالة",
  "it": "Salva stato",
  "ru": "Сохранить состояние"
 },
 "ステートを読み込む": {
  "en": "Load state",
  "zh": "读取状态",
  "ar": "تحميل الحالة",
  "it": "Carica stato",
  "ru": "Загрузить состояние"
 },
 "ステートを削除": {
  "en": "Delete state",
  "zh": "删除存档",
  "ar": "حذف الحالة",
  "it": "Elimina stato",
  "ru": "Удалить сохранение"
 },
 "保存済みステートはありません": {
  "en": "No saved states yet",
  "zh": "暂无已保存的存档",
  "ar": "لا توجد حالات محفوظة بعد",
  "it": "Nessuno stato salvato",
  "ru": "Сохранений пока нет"
 },
 "スロット {n}": {
  "en": "Slot {n}",
  "zh": "槽位 {n}",
  "ar": "الخانة {n}",
  "it": "Slot {n}",
  "ru": "Слот {n}"
 },
 "{date} ・ {size}": {
  "en": "{date} · {size}",
  "zh": "{date} ・ {size}",
  "ar": "{date} · {size}",
  "it": "{date} · {size}",
  "ru": "{date} · {size}"
 },
 "ステートを保存しました（{size}）": {
  "en": "State saved ({size})",
  "zh": "状态已保存（{size}）",
  "ar": "تم حفظ الحالة ({size})",
  "it": "Stato salvato ({size})",
  "ru": "Состояние сохранено ({size})"
 },
 "ステートの保存に失敗しました。ブラウザの保存容量が不足している可能性があります。": {
  "en": "Failed to save the state. The browser storage quota may be full.",
  "zh": "状态保存失败。浏览器存储空间可能不足。",
  "ar": "فشل حفظ الحالة. قد تكون مساحة تخزين المتصفح ممتلئة.",
  "it": "Salvataggio dello stato non riuscito. La quota di archiviazione del browser potrebbe essere esaurita.",
  "ru": "Не удалось сохранить состояние. Возможно, хранилище браузера переполнено."
 },
 "ステートを読み込みました": {
  "en": "State loaded",
  "zh": "状态已读取",
  "ar": "تم تحميل الحالة",
  "it": "Stato caricato",
  "ru": "Состояние загружено"
 },
 "ステートの読み込みに失敗しました。先に同じ ROM を読み込んでください。": {
  "en": "Failed to load the state. Load the same ROM first.",
  "zh": "状态读取失败。请先加载相同的 ROM。",
  "ar": "فشل تحميل الحالة. حمّل ملف ROM نفسه أولًا.",
  "it": "Caricamento dello stato non riuscito. Carica prima la stessa ROM.",
  "ru": "Не удалось загрузить состояние. Сначала загрузите тот же ROM."
 },
 "保存容量の注意：ステートには ROM データも含まれるため、1件あたり数百KB〜数MBになります。ブラウザの保存上限を超えると保存できません。": {
  "en": "Storage note: a state also contains the ROM data, so each one is several hundred KB to a few MB. Saving fails if the browser storage limit is exceeded.",
  "zh": "存储提示：存档中包含 ROM 数据，每份约为数百 KB 到数 MB。超过浏览器存储上限将无法保存。",
  "ar": "ملاحظة التخزين: تحتوي الحالة أيضًا على بيانات ROM، لذا يبلغ حجم كل منها من مئات الكيلوبايتات إلى بضعة ميغابايتات. يفشل الحفظ عند تجاوز حد تخزين المتصفح.",
  "it": "Nota sull'archiviazione: uno stato contiene anche i dati della ROM, quindi ciascuno occupa da alcune centinaia di KB a qualche MB. Se superi il limite del browser, il salvataggio non riuscirà.",
  "ru": "Примечание о хранилище: состояние также содержит данные ROM, поэтому каждое занимает от нескольких сотен КБ до нескольких МБ. При превышении лимита браузера сохранение не удастся."
 },
 "操作方法": {
  "en": "Controls",
  "zh": "操作方法",
  "ar": "التحكم",
  "it": "Comandi",
  "ru": "Управление"
 },
 "方向キー：十字キー": {
  "en": "Arrow keys: D-pad",
  "zh": "方向键：十字键",
  "ar": "مفاتيح الأسهم: لوحة الاتجاهات",
  "it": "Frecce: croce direzionale",
  "ru": "Стрелки: крестовина"
 },
 "Z キー：B ボタン": {
  "en": "Z key: B button",
  "zh": "Z 键：B 按钮",
  "ar": "مفتاح Z: زر B",
  "it": "Tasto Z: pulsante B",
  "ru": "Клавиша Z: кнопка B"
 },
 "X キー：A ボタン": {
  "en": "X key: A button",
  "zh": "X 键：A 按钮",
  "ar": "مفتاح X: زر A",
  "it": "Tasto X: pulsante A",
  "ru": "Клавиша X: кнопка A"
 },
 "Enter：スタート": {
  "en": "Enter: Start",
  "zh": "Enter：开始",
  "ar": "Enter: بدء",
  "it": "Invio: Start",
  "ru": "Enter: старт"
 },
 "Shift：セレクト": {
  "en": "Shift: Select",
  "zh": "Shift：选择",
  "ar": "Shift: تحديد",
  "it": "Maiusc: Select",
  "ru": "Shift: выбор"
 },
 "ゲームパッド対応：接続したゲームパッドでも操作できます": {
  "en": "Gamepad supported: you can also play with a connected gamepad",
  "zh": "支持手柄：连接手柄后也可以操作",
  "ar": "يدعم يد التحكم: يمكنك اللعب أيضًا باستخدام يد تحكم متصلة",
  "it": "Gamepad supportato: puoi giocare anche con un gamepad collegato",
  "ru": "Поддержка геймпада: можно играть и с подключённым геймпадом"
 },
 "ゲームパッド接続中": {
  "en": "Gamepad connected",
  "zh": "手柄已连接",
  "ar": "يد التحكم متصلة",
  "it": "Gamepad collegato",
  "ru": "Геймпад подключён"
 },
 "スタート": {
  "en": "Start",
  "zh": "开始",
  "ar": "بدء",
  "it": "Start",
  "ru": "Старт"
 },
 "セレクト": {
  "en": "Select",
  "zh": "选择",
  "ar": "تحديد",
  "it": "Select",
  "ru": "Выбор"
 },
 "スクリーンショットを保存": {
  "en": "Save screenshot",
  "zh": "保存截图",
  "ar": "حفظ لقطة شاشة",
  "it": "Salva schermata",
  "ru": "Сохранить снимок экрана"
 },
 "スクリーンショットを保存しました": {
  "en": "Screenshot saved",
  "zh": "截图已保存",
  "ar": "تم حفظ لقطة الشاشة",
  "it": "Schermata salvata",
  "ru": "Снимок экрана сохранён"
 },
 "スクリーンショットの保存に失敗しました": {
  "en": "Failed to save the screenshot",
  "zh": "截图保存失败",
  "ar": "فشل حفظ لقطة الشاشة",
  "it": "Salvataggio della schermata non riuscito",
  "ru": "Не удалось сохранить снимок экрана"
 },
 "フルスクリーン": {
  "en": "Fullscreen",
  "zh": "全屏",
  "ar": "ملء الشاشة",
  "it": "Schermo intero",
  "ru": "Полный экран"
 },
 "フルスクリーンを終了": {
  "en": "Exit fullscreen",
  "zh": "退出全屏",
  "ar": "إنهاء ملء الشاشة",
  "it": "Esci da schermo intero",
  "ru": "Выйти из полноэкранного режима"
 },
 "描画": {
  "en": "Rendering",
  "zh": "渲染",
  "ar": "العرض",
  "it": "Rendering",
  "ru": "Отображение"
 },
 "ドット絵": {
  "en": "Pixelated",
  "zh": "像素风格",
  "ar": "بكسلي",
  "it": "Pixel",
  "ru": "Пиксельное"
 },
 "なめらか": {
  "en": "Smooth",
  "zh": "平滑",
  "ar": "ناعم",
  "it": "Morbido",
  "ru": "Сглаженное"
 },
 "P キー：一時停止／再開、M キー：ミュート切替、F キー：フルスクリーン切替": {
  "en": "P key: pause/resume, M key: toggle mute, F key: toggle fullscreen",
  "zh": "P 键：暂停/继续，M 键：切换静音，F 键：切换全屏",
  "ar": "مفتاح P: إيقاف مؤقت/استئناف، مفتاح M: تبديل الكتم، مفتاح F: تبديل ملء الشاشة",
  "it": "Tasto P: pausa/riprendi, tasto M: attiva/disattiva audio, tasto F: schermo intero",
  "ru": "Клавиша P: пауза/продолжить, M: звук вкл/выкл, F: полный экран"
 }
};

registerDict(dict);
export default dict;
