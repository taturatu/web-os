// Dictionary (scope: GadgetApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "ガジェット工作モニター": {
  "en": "Gadget Workbench Monitor",
  "zh": "小工具制作监视器",
  "ar": "شاشة مراقبة الأجهزة الإلكترونية",
  "it": "Monitor da banco per gadget",
  "ru": "Монитор для электронных самоделок"
 },
 "このブラウザは Web Serial API に対応していません（Chrome / Edge などの対応ブラウザで開いてください）。": {
  "en": "This browser does not support the Web Serial API. Open this app in a supporting browser such as Chrome or Edge.",
  "zh": "此浏览器不支持 Web Serial API。请使用 Chrome / Edge 等支持的浏览器打开。",
  "ar": "هذا المتصفح لا يدعم Web Serial API. افتح التطبيق في متصفح داعم مثل Chrome أو Edge.",
  "it": "Questo browser non supporta le Web Serial API. Apri l'app in un browser compatibile come Chrome o Edge.",
  "ru": "Этот браузер не поддерживает Web Serial API. Откройте приложение в поддерживающем браузере, например Chrome или Edge."
 },
 "この環境は Web Bluetooth API に対応していません（Chrome / Edge などの対応ブラウザ・対応 OS で開いてください）。": {
  "en": "This environment does not support the Web Bluetooth API. Open this app in a supporting browser and OS, such as Chrome or Edge.",
  "zh": "此环境不支持 Web Bluetooth API。请在 Chrome / Edge 等支持的浏览器和操作系统中打开。",
  "ar": "هذه البيئة لا تدعم Web Bluetooth API. افتح التطبيق في متصفح ونظام تشغيل داعمين مثل Chrome أو Edge.",
  "it": "Questo ambiente non supporta le Web Bluetooth API. Apri l'app in un browser e sistema operativo compatibili, come Chrome o Edge.",
  "ru": "Эта среда не поддерживает Web Bluetooth API. Откройте приложение в поддерживающем браузере и ОС, например Chrome или Edge."
 },
 "ボーレート": {
  "en": "Baud rate",
  "zh": "波特率",
  "ar": "معدل الباود",
  "it": "Baud rate",
  "ru": "Скорость (бод)"
 },
 "接続": {
  "en": "Connect",
  "zh": "连接",
  "ar": "اتصال",
  "it": "Connetti",
  "ru": "Подключить"
 },
 "切断": {
  "en": "Disconnect",
  "zh": "断开",
  "ar": "قطع الاتصال",
  "it": "Disconnetti",
  "ru": "Отключить"
 },
 "接続済み": {
  "en": "Connected",
  "zh": "已连接",
  "ar": "متصل",
  "it": "Connesso",
  "ru": "Подключено"
 },
 "未接続": {
  "en": "Not connected",
  "zh": "未连接",
  "ar": "غير متصل",
  "it": "Non connesso",
  "ru": "Не подключено"
 },
 "接続に失敗しました：{error}": {
  "en": "Connection failed: {error}",
  "zh": "连接失败：{error}",
  "ar": "فشل الاتصال: {error}",
  "it": "Connessione non riuscita: {error}",
  "ru": "Не удалось подключиться: {error}"
 },
 "受信ログ": {
  "en": "Received log",
  "zh": "接收日志",
  "ar": "سجل الاستقبال",
  "it": "Log ricevuto",
  "ru": "Журнал приёма"
 },
 "ログをクリア": {
  "en": "Clear log",
  "zh": "清空日志",
  "ar": "مسح السجل",
  "it": "Cancella log",
  "ru": "Очистить журнал"
 },
 "ログを保存": {
  "en": "Save log",
  "zh": "保存日志",
  "ar": "حفظ السجل",
  "it": "Salva log",
  "ru": "Сохранить журнал"
 },
 "送信コマンド": {
  "en": "Send command",
  "zh": "发送命令",
  "ar": "إرسال أمر",
  "it": "Invia comando",
  "ru": "Отправить команду"
 },
 "送信": {
  "en": "Send",
  "zh": "发送",
  "ar": "إرسال",
  "it": "Invia",
  "ru": "Отправить"
 },
 "改行を付ける": {
  "en": "Append newline",
  "zh": "附加换行符",
  "ar": "إضافة سطر جديد",
  "it": "Aggiungi a capo",
  "ru": "Добавлять перевод строки"
 },
 "ライブグラフ": {
  "en": "Live graph",
  "zh": "实时图表",
  "ar": "رسم بياني مباشر",
  "it": "Grafico live",
  "ru": "Живой график"
 },
 "グラフをクリア": {
  "en": "Clear graph",
  "zh": "清空图表",
  "ar": "مسح الرسم البياني",
  "it": "Cancella grafico",
  "ru": "Очистить график"
 },
 "表示点数": {
  "en": "Points shown",
  "zh": "显示点数",
  "ar": "النقاط المعروضة",
  "it": "Punti mostrati",
  "ru": "Отображаемые точки"
 },
 "系列 {n}": {
  "en": "Series {n}",
  "zh": "系列 {n}",
  "ar": "السلسلة {n}",
  "it": "Serie {n}",
  "ru": "Ряд {n}"
 },
 "サービス UUID": {
  "en": "Service UUID",
  "zh": "服务 UUID",
  "ar": "UUID الخدمة",
  "it": "UUID del servizio",
  "ru": "UUID сервиса"
 },
 "キャラクタリスティクス UUID": {
  "en": "Characteristic UUID",
  "zh": "特征 UUID",
  "ar": "UUID الخاصية",
  "it": "UUID della caratteristica",
  "ru": "UUID характеристики"
 },
 "UUID は 16bit 形式（例：180f や 0x180f）、128bit 形式、または battery_service のような名前で指定できます。": {
  "en": "A UUID can be a 16-bit value (e.g. 180f or 0x180f), a 128-bit UUID, or a name such as battery_service.",
  "zh": "UUID 可以是 16 位值（例如 180f 或 0x180f）、128 位 UUID，或 battery_service 这样的名称。",
  "ar": "يمكن أن يكون UUID قيمة 16 بت (مثل 180f أو 0x180f) أو UUID بطول 128 بت أو اسمًا مثل battery_service.",
  "it": "Un UUID può essere un valore a 16 bit (es. 180f o 0x180f), un UUID a 128 bit o un nome come battery_service.",
  "ru": "UUID может быть 16-битным значением (например, 180f или 0x180f), 128-битным UUID или именем, например battery_service."
 },
 "デバイス名": {
  "en": "Device name",
  "zh": "设备名称",
  "ar": "اسم الجهاز",
  "it": "Nome dispositivo",
  "ru": "Имя устройства"
 },
 "通知": {
  "en": "Notification",
  "zh": "通知",
  "ar": "إشعار",
  "it": "Notifica",
  "ru": "Уведомление"
 },
 "読み取り": {
  "en": "Read value",
  "zh": "读取值",
  "ar": "قراءة القيمة",
  "it": "Leggi valore",
  "ru": "Прочитать значение"
 },
 "通知を開始": {
  "en": "Start notifications",
  "zh": "开始通知",
  "ar": "بدء الإشعارات",
  "it": "Avvia notifiche",
  "ru": "Включить уведомления"
 },
 "通知を停止": {
  "en": "Stop notifications",
  "zh": "停止通知",
  "ar": "إيقاف الإشعارات",
  "it": "Ferma notifiche",
  "ru": "Отключить уведомления"
 },
 "通知と読み取り結果": {
  "en": "Notifications & read results",
  "zh": "通知与读取结果",
  "ar": "الإشعارات ونتائج القراءة",
  "it": "Notifiche e risultati di lettura",
  "ru": "Уведомления и результаты чтения"
 },
 "読み取り可": {
  "en": "Readable",
  "zh": "可读",
  "ar": "قابل للقراءة",
  "it": "Leggibile",
  "ru": "Чтение"
 },
 "書き込み可": {
  "en": "Writable",
  "zh": "可写",
  "ar": "قابل للكتابة",
  "it": "Scrivibile",
  "ru": "Запись"
 },
 "通知可": {
  "en": "Notifiable",
  "zh": "可通知",
  "ar": "قابل للإشعار",
  "it": "Notificabile",
  "ru": "Уведомления"
 },
 "操作に失敗しました：{error}": {
  "en": "Operation failed: {error}",
  "zh": "操作失败：{error}",
  "ar": "فشلت العملية: {error}",
  "it": "Operazione non riuscita: {error}",
  "ru": "Операция не удалась: {error}"
 }
};

registerDict(dict);
export default dict;
