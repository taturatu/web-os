// Dictionary (scope: AirdropApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "AirDrop（P2P転送）": {
  "en": "AirDrop (P2P transfer)",
  "zh": "AirDrop（P2P 传输）",
  "ar": "AirDrop (نقل P2P)",
  "it": "AirDrop (trasferimento P2P)",
  "ru": "AirDrop (P2P-передача)"
 },
 "サーバーを介さず、ブラウザ同士（WebRTC）でファイルとテキストを直接送り合います。接続コードの受け渡しだけ手動で行います。": {
  "en": "Send files and text directly between browsers (WebRTC) with no server in between. Only the connection codes are exchanged by hand.",
  "zh": "无需服务器，浏览器之间通过 WebRTC 直接互传文件和文本。只需手动交换连接代码。",
  "ar": "أرسل الملفات والنصوص مباشرة بين المتصفحات (WebRTC) دون خادم وسيط. يتم تبادل رموز الاتصال يدويًا فقط.",
  "it": "Invia file e testo direttamente tra browser (WebRTC), senza server intermedi. Solo i codici di connessione si scambiano a mano.",
  "ru": "Отправляйте файлы и текст напрямую между браузерами (WebRTC) без промежуточного сервера. Вручную обмениваются только коды подключения."
 },
 "接続の状態": {
  "en": "Connection status",
  "zh": "连接状态",
  "ar": "حالة الاتصال",
  "it": "Stato della connessione",
  "ru": "Состояние подключения"
 },
 "未接続": {
  "en": "Not connected",
  "zh": "未连接",
  "ar": "غير متصل",
  "it": "Non connesso",
  "ru": "Не подключено"
 },
 "接続コードを作成中…": {
  "en": "Creating a connection code…",
  "zh": "正在生成连接代码…",
  "ar": "جارٍ إنشاء رمز الاتصال…",
  "it": "Creazione del codice di connessione…",
  "ru": "Создание кода подключения…"
 },
 "相手の接続コードを待っています": {
  "en": "Waiting for the other side's code",
  "zh": "等待对方的连接代码",
  "ar": "في انتظار رمز الطرف الآخر",
  "it": "In attesa del codice dell'altra parte",
  "ru": "Ожидание кода другой стороны"
 },
 "接続中…": {
  "en": "Connecting…",
  "zh": "连接中…",
  "ar": "جارٍ الاتصال…",
  "it": "Connessione…",
  "ru": "Подключение…"
 },
 "接続しました": {
  "en": "Connected",
  "zh": "已连接",
  "ar": "تم الاتصال",
  "it": "Connesso",
  "ru": "Подключено"
 },
 "切断しました": {
  "en": "Disconnected",
  "zh": "已断开",
  "ar": "تم قطع الاتصال",
  "it": "Disconnesso",
  "ru": "Отключено"
 },
 "接続に失敗しました": {
  "en": "Connection failed",
  "zh": "连接失败",
  "ar": "فشل الاتصال",
  "it": "Connessione non riuscita",
  "ru": "Не удалось подключиться"
 },
 "① 自分から接続する": {
  "en": "1. Start a connection",
  "zh": "① 由我发起连接",
  "ar": "١. ابدأ اتصالًا",
  "it": "① Avvia una connessione",
  "ru": "① Начать подключение"
 },
 "接続コードを作成": {
  "en": "Create a connection code",
  "zh": "生成连接代码",
  "ar": "إنشاء رمز اتصال",
  "it": "Crea un codice di connessione",
  "ru": "Создать код подключения"
 },
 "あなたの接続コード": {
  "en": "Your connection code",
  "zh": "你的连接代码",
  "ar": "رمز الاتصال الخاص بك",
  "it": "Il tuo codice di connessione",
  "ru": "Ваш код подключения"
 },
 "このコードを相手に渡し、相手が作った応答コードを下に貼ってください。": {
  "en": "Give this code to the other person, then paste the answer code they create below.",
  "zh": "将此代码发给对方，然后把对方生成的应答代码粘贴到下方。",
  "ar": "أعطِ هذا الرمز للطرف الآخر، ثم الصق رمز الرد الذي ينشئه أدناه.",
  "it": "Dai questo codice all'altra persona, poi incolla qui sotto il codice di risposta che crea.",
  "ru": "Передайте этот код другому человеку, затем вставьте ниже созданный им код ответа."
 },
 "相手の応答コード": {
  "en": "Their answer code",
  "zh": "对方的应答代码",
  "ar": "رمز الرد الخاص بهم",
  "it": "Il loro codice di risposta",
  "ru": "Их код ответа"
 },
 "応答コードをここに貼り付け": {
  "en": "Paste the answer code here",
  "zh": "在此粘贴应答代码",
  "ar": "الصق رمز الرد هنا",
  "it": "Incolla qui il codice di risposta",
  "ru": "Вставьте код ответа сюда"
 },
 "応答コードで接続": {
  "en": "Connect with the answer code",
  "zh": "使用应答代码连接",
  "ar": "اتصل برمز الرد",
  "it": "Connetti con il codice di risposta",
  "ru": "Подключиться по коду ответа"
 },
 "② 相手から接続する": {
  "en": "2. Join a connection",
  "zh": "② 加入对方的连接",
  "ar": "٢. انضم إلى اتصال",
  "it": "② Partecipa a una connessione",
  "ru": "② Присоединиться к подключению"
 },
 "相手の接続コード": {
  "en": "Their connection code",
  "zh": "对方的连接代码",
  "ar": "رمز اتصالهم",
  "it": "Il loro codice di connessione",
  "ru": "Их код подключения"
 },
 "相手の接続コードをここに貼り付け": {
  "en": "Paste their connection code here",
  "zh": "在此粘贴对方的连接代码",
  "ar": "الصق رمز اتصالهم هنا",
  "it": "Incolla qui il loro codice di connessione",
  "ru": "Вставьте сюда их код подключения"
 },
 "応答コードを作成": {
  "en": "Create an answer code",
  "zh": "生成应答代码",
  "ar": "إنشاء رمز رد",
  "it": "Crea un codice di risposta",
  "ru": "Создать код ответа"
 },
 "あなたの応答コード": {
  "en": "Your answer code",
  "zh": "你的应答代码",
  "ar": "رمز الرد الخاص بك",
  "it": "Il tuo codice di risposta",
  "ru": "Ваш код ответа"
 },
 "この応答コードを相手に渡してください。渡し終わると自動で接続します。": {
  "en": "Give this answer code to the other person. The connection starts automatically once they use it.",
  "zh": "将此应答代码发给对方。对方使用后将自动建立连接。",
  "ar": "أعطِ رمز الرد هذا للطرف الآخر. سيبدأ الاتصال تلقائيًا بمجرد استخدامه.",
  "it": "Dai questo codice di risposta all'altra persona. La connessione partirà automaticamente appena lo userà.",
  "ru": "Передайте этот код ответа другому человеку. Подключение начнётся автоматически, как только он его использует."
 },
 "コードをコピー": {
  "en": "Copy code",
  "zh": "复制代码",
  "ar": "نسخ الرمز",
  "it": "Copia codice",
  "ru": "Копировать код"
 },
 "コピーしました": {
  "en": "Copied",
  "zh": "已复制",
  "ar": "تم النسخ",
  "it": "Copiato",
  "ru": "Скопировано"
 },
 "接続コードが長すぎて QR コードに収まりませんでした。テキストで渡してください。": {
  "en": "The connection code was too long to fit in a QR code. Please share it as text.",
  "zh": "连接代码过长，无法放入二维码。请以文本形式发送。",
  "ar": "رمز الاتصال طويل جدًا بحيث لا يتسع في رمز QR. يرجى مشاركته كنص.",
  "it": "Il codice di connessione è troppo lungo per un codice QR. Condividilo come testo.",
  "ru": "Код подключения слишком длинный для QR-кода. Передайте его текстом."
 },
 "接続を切る": {
  "en": "Disconnect",
  "zh": "断开连接",
  "ar": "قطع الاتصال",
  "it": "Disconnetti",
  "ru": "Отключиться"
 },
 "STUN サーバー": {
  "en": "STUN servers",
  "zh": "STUN 服务器",
  "ar": "خوادم STUN",
  "it": "Server STUN",
  "ru": "STUN-серверы"
 },
 "カンマ区切りで複数指定できます。接続できない環境では空欄も試してください。": {
  "en": "Separate multiple servers with commas. If a network blocks connections, try leaving this empty.",
  "zh": "可用逗号分隔多个服务器。若网络无法连接，也可尝试留空。",
  "ar": "افصل بين عدة خوادم بفواصل. إذا كانت الشبكة تحظر الاتصالات، جرّب ترك هذا فارغًا.",
  "it": "Separa più server con virgole. Se la rete blocca le connessioni, prova a lasciarlo vuoto.",
  "ru": "Несколько серверов разделяются запятыми. Если сеть блокирует подключения, попробуйте оставить поле пустым."
 },
 "テキストを送る": {
  "en": "Send a text",
  "zh": "发送文本",
  "ar": "إرسال نص",
  "it": "Invia un testo",
  "ru": "Отправить текст"
 },
 "送りたいテキストを入力": {
  "en": "Type the text to send",
  "zh": "输入要发送的文本",
  "ar": "اكتب النص المراد إرساله",
  "it": "Scrivi il testo da inviare",
  "ru": "Введите текст для отправки"
 },
 "送信": {
  "en": "Send",
  "zh": "发送",
  "ar": "إرسال",
  "it": "Invia",
  "ru": "Отправить"
 },
 "ファイルを送る": {
  "en": "Send files",
  "zh": "发送文件",
  "ar": "إرسال ملفات",
  "it": "Invia file",
  "ru": "Отправить файлы"
 },
 "ファイルを選ぶ（複数可）": {
  "en": "Choose files (multiple allowed)",
  "zh": "选择文件（可多选）",
  "ar": "اختر ملفات (يمكن اختيار عدة ملفات)",
  "it": "Scegli file (anche più di uno)",
  "ru": "Выбрать файлы (можно несколько)"
 },
 "ここにファイルをドロップしても送れます": {
  "en": "You can also drop files here to send them",
  "zh": "也可以将文件拖放到这里发送",
  "ar": "يمكنك أيضًا إسقاط الملفات هنا لإرسالها",
  "it": "Puoi anche trascinare qui i file per inviarli",
  "ru": "Файлы для отправки можно также перетащить сюда"
 },
 "接続してから送れます": {
  "en": "Connect first to send",
  "zh": "连接后才能发送",
  "ar": "اتصل أولًا للإرسال",
  "it": "Connettiti prima di inviare",
  "ru": "Сначала подключитесь, чтобы отправлять"
 },
 "送受信の状況": {
  "en": "Transfers",
  "zh": "传输情况",
  "ar": "عمليات النقل",
  "it": "Trasferimenti",
  "ru": "Передачи"
 },
 "まだ送受信はありません": {
  "en": "No transfers yet",
  "zh": "暂无传输记录",
  "ar": "لا توجد عمليات نقل بعد",
  "it": "Nessun trasferimento finora",
  "ru": "Передач пока нет"
 },
 "送信中": {
  "en": "Sending",
  "zh": "发送中",
  "ar": "جارٍ الإرسال",
  "it": "Invio in corso",
  "ru": "Отправка"
 },
 "受信中": {
  "en": "Receiving",
  "zh": "接收中",
  "ar": "جارٍ الاستلام",
  "it": "Ricezione in corso",
  "ru": "Получение"
 },
 "送信完了": {
  "en": "Sent",
  "zh": "发送完成",
  "ar": "تم الإرسال",
  "it": "Inviato",
  "ru": "Отправлено"
 },
 "受信完了": {
  "en": "Received",
  "zh": "接收完成",
  "ar": "تم الاستلام",
  "it": "Ricevuto",
  "ru": "Получено"
 },
 "保存する": {
  "en": "Save",
  "zh": "保存",
  "ar": "حفظ",
  "it": "Salva",
  "ru": "Сохранить"
 },
 "受信したテキスト": {
  "en": "Received text",
  "zh": "收到的文本",
  "ar": "النص المستلم",
  "it": "Testo ricevuto",
  "ru": "Полученный текст"
 },
 "あなた": {
  "en": "You",
  "zh": "你",
  "ar": "أنت",
  "it": "Tu",
  "ru": "Вы"
 },
 "相手": {
  "en": "Peer",
  "zh": "对方",
  "ar": "الطرف الآخر",
  "it": "Altro",
  "ru": "Собеседник"
 },
 "コードの形式が正しくありません": {
  "en": "The code format is not valid",
  "zh": "代码格式不正确",
  "ar": "تنسيق الرمز غير صالح",
  "it": "Il formato del codice non è valido",
  "ru": "Неверный формат кода"
 },
 "接続コードを作成しました": {
  "en": "Connection code created",
  "zh": "连接代码已生成",
  "ar": "تم إنشاء رمز الاتصال",
  "it": "Codice di connessione creato",
  "ru": "Код подключения создан"
 },
 "クリップボードから貼り付け": {
  "en": "Paste from clipboard",
  "zh": "从剪贴板粘贴",
  "ar": "لصق من الحافظة",
  "it": "Incolla dagli appunti",
  "ru": "Вставить из буфера обмена"
 },
 "クリップボードを読めませんでした。手動で貼り付けてください。": {
  "en": "Could not read the clipboard. Please paste it manually.",
  "zh": "无法读取剪贴板。请手动粘贴。",
  "ar": "تعذرت قراءة الحافظة. يرجى اللصق يدويًا.",
  "it": "Impossibile leggere gli appunti. Incolla manualmente.",
  "ru": "Не удалось прочитать буфер обмена. Вставьте вручную."
 },
 "会話をクリア": {
  "en": "Clear conversation",
  "zh": "清除对话",
  "ar": "مسح المحادثة",
  "it": "Cancella conversazione",
  "ru": "Очистить разговор"
 },
 "コピー": {
  "en": "Copy",
  "zh": "复制",
  "ar": "نسخ",
  "it": "Copia",
  "ru": "Копировать"
 },
 "完了した履歴をクリア": {
  "en": "Clear finished history",
  "zh": "清除已完成的记录",
  "ar": "مسح السجل المكتمل",
  "it": "Cancella cronologia completata",
  "ru": "Очистить завершённую историю"
 },
 "合計 {count} 件 ・ 送信 {sent} / 受信 {recv}": {
  "en": "{count} total · Sent {sent} / Received {recv}",
  "zh": "共 {count} 条 · 发送 {sent} / 接收 {recv}",
  "ar": "المجموع {count} · المرسل {sent} / المستلم {recv}",
  "it": "Totale {count} · Inviati {sent} / Ricevuti {recv}",
  "ru": "Всего {count} · Отправлено {sent} / Получено {recv}"
 },
 "同じアカウントで開いている他の端末と、そのままファイルや文字を送り合えます。つなぐのにコードは要りません。": {
  "en": "Send files and text straight to your other devices that are open with the same account. No codes needed to connect.",
  "zh": "可以直接与登录同一账号的其他设备互传文件和文本，连接无需代码。",
  "ar": "أرسل الملفات والنصوص مباشرة إلى أجهزتك الأخرى المفتوحة بنفس الحساب. لا حاجة إلى رموز للاتصال.",
  "it": "Invia file e testo direttamente agli altri tuoi dispositivi aperti con lo stesso account. Non servono codici per connettersi.",
  "ru": "Отправляйте файлы и текст напрямую на свои другие устройства, открытые под тем же аккаунтом. Коды для подключения не нужны."
 },
 "準備しています…": {
  "en": "Getting ready…",
  "zh": "正在准备…",
  "ar": "جارٍ التجهيز…",
  "it": "Preparazione…",
  "ru": "Подготовка…"
 },
 "つなぎ中…": {
  "en": "Connecting…",
  "zh": "正在连接…",
  "ar": "جارٍ الاتصال…",
  "it": "Connessione…",
  "ru": "Подключение…"
 },
 "まだつながっていません": {
  "en": "Not connected yet",
  "zh": "尚未连接",
  "ar": "غير متصل بعد",
  "it": "Non ancora connesso",
  "ru": "Пока не подключено"
 },
 "うまくつながりませんでした": {
  "en": "Could not connect",
  "zh": "连接失败",
  "ar": "تعذر الاتصال",
  "it": "Connessione non riuscita",
  "ru": "Не удалось подключиться"
 },
 "{name} とつながりました": {
  "en": "Connected with {name}",
  "zh": "已与 {name} 连接",
  "ar": "تم الاتصال بـ {name}",
  "it": "Connesso con {name}",
  "ru": "Подключено к {name}"
 },
 "相手が接続を切りました": {
  "en": "The other side disconnected",
  "zh": "对方已断开连接",
  "ar": "قطع الطرف الآخر الاتصال",
  "it": "L'altra parte si è disconnessa",
  "ru": "Другая сторона отключилась"
 },
 "{name} さんから、つなぎたいと申し込みが来ています": {
  "en": "{name} wants to connect with you",
  "zh": "{name} 请求与你连接",
  "ar": "{name} يريد الاتصال بك",
  "it": "{name} vuole connettersi con te",
  "ru": "{name} хочет подключиться к вам"
 },
 "受けける": {
  "en": "Accept",
  "zh": "接受",
  "ar": "قبول",
  "it": "Accetta",
  "ru": "Принять"
 },
 "断る": {
  "en": "Decline",
  "zh": "拒绝",
  "ar": "رفض",
  "it": "Rifiuta",
  "ru": "Отклонить"
 },
 "{name} さんに申し込み中です。相手が受けるとつながります。": {
  "en": "Asking {name} to connect. You will be connected when they accept.",
  "zh": "正在向 {name} 发出连接请求。对方接受后即可连接。",
  "ar": "جارٍ طلب الاتصال بـ {name}. ستتصل عندما يقبل.",
  "it": "Richiesta di connessione a {name} in corso. Vi connetterete quando accetterà.",
  "ru": "Запрос на подключение к {name}. Подключение произойдёт, когда он примет."
 },
 "やめる": {
  "en": "Cancel",
  "zh": "取消",
  "ar": "إلغاء",
  "it": "Annulla",
  "ru": "Отмена"
 },
 "{name} さんは今は受け取れませんでした": {
  "en": "{name} could not accept right now",
  "zh": "{name} 现在无法接受",
  "ar": "لم يتمكن {name} من القبول الآن",
  "it": "{name} non ha potuto accettare ora",
  "ru": "{name} сейчас не может принять"
 },
 "申し込みを送れませんでした。相手が一覧にいることを確かめてください。": {
  "en": "Could not send the request. Make sure the other device is still in the list.",
  "zh": "无法发送请求。请确认对方设备仍在列表中。",
  "ar": "تعذر إرسال الطلب. تأكد من أن الجهاز الآخر ما زال في القائمة.",
  "it": "Impossibile inviare la richiesta. Verifica che l'altro dispositivo sia ancora nell'elenco.",
  "ru": "Не удалось отправить запрос. Убедитесь, что другое устройство всё ещё в списке."
 },
 "つなげる端末": {
  "en": "Devices you can connect to",
  "zh": "可连接的设备",
  "ar": "الأجهزة التي يمكنك الاتصال بها",
  "it": "Dispositivi a cui connettersi",
  "ru": "Устройства для подключения"
 },
 "つなぐ": {
  "en": "Connect",
  "zh": "连接",
  "ar": "اتصال",
  "it": "Connetti",
  "ru": "Подключить"
 },
 "アカウントでログインすると、自分の他の端末がここに自動で出てきます。合言葉でもつなげます。": {
  "en": "Sign in with an account and your other devices will appear here automatically. You can also connect with a room code.",
  "zh": "登录账号后，你的其他设备会自动显示在这里。也可以用房间口令连接。",
  "ar": "سجّل الدخول بحساب وستظهر أجهزتك الأخرى هنا تلقائيًا. يمكنك أيضًا الاتصال بكلمة غرفة.",
  "it": "Accedi con un account e gli altri tuoi dispositivi appariranno qui automaticamente. Puoi anche connetterti con un codice stanza.",
  "ru": "Войдите в аккаунт, и ваши другие устройства появятся здесь автоматически. Можно также подключиться по коду комнаты."
 },
 "いま他の端末が見つかりません。相手の端末でも Web OS を開いて、同じアカウントでログインしてください。": {
  "en": "No other device found right now. Open Web OS on the other device and sign in with the same account.",
  "zh": "目前没有找到其他设备。请在对方设备上打开 Web OS 并登录同一账号。",
  "ar": "لا توجد أجهزة أخرى الآن. افتح Web OS على الجهاز الآخر وسجّل الدخول بنفس الحساب.",
  "it": "Nessun altro dispositivo trovato ora. Apri Web OS sull'altro dispositivo e accedi con lo stesso account.",
  "ru": "Другие устройства пока не найдены. Откройте Web OS на другом устройстве и войдите в тот же аккаунт."
 },
 "合言葉でつなぐ（別のアカウントの相手と）": {
  "en": "Connect with a room code (for someone on a different account)",
  "zh": "用口令连接（与不同账号的人）",
  "ar": "الاتصال بكلمة غرفة (لشخص لديه حساب مختلف)",
  "it": "Connetti con un codice stanza (per chi ha un account diverso)",
  "ru": "Подключение по коду комнаты (для человека с другим аккаунтом)"
 },
 "合言葉を作る": {
  "en": "Create a room code",
  "zh": "创建口令",
  "ar": "إنشاء كلمة غرفة",
  "it": "Crea un codice stanza",
  "ru": "Создать код комнаты"
 },
 "5桁の数字": {
  "en": "5-digit number",
  "zh": "5位数字",
  "ar": "رقم من 5 خانات",
  "it": "Numero di 5 cifre",
  "ru": "5-значное число"
 },
 "部屋に入る": {
  "en": "Join the room",
  "zh": "进入房间",
  "ar": "دخول الغرفة",
  "it": "Entra nella stanza",
  "ru": "Войти в комнату"
 },
 "あなたの合言葉": {
  "en": "Your room code",
  "zh": "你的口令",
  "ar": "كلمة الغرفة الخاصة بك",
  "it": "Il tuo codice stanza",
  "ru": "Ваш код комнаты"
 },
 "この番号を相手に伝えてください。番号の有効期限は10分です。": {
  "en": "Tell this number to the other person. It stays valid for 10 minutes.",
  "zh": "请把这个号码告诉对方。号码有效期为10分钟。",
  "ar": "أخبر الطرف الآخر بهذا الرقم. يبقى صالحًا لمدة 10 دقائق.",
  "it": "Comunica questo numero all'altra persona. Resta valido per 10 minuti.",
  "ru": "Сообщите этот номер другому человеку. Он действителен 10 минут."
 },
 "部屋を出る": {
  "en": "Leave the room",
  "zh": "离开房间",
  "ar": "مغادرة الغرفة",
  "it": "Lascia la stanza",
  "ru": "Покинуть комнату"
 },
 "合言葉は5桁の数字で入れてください": {
  "en": "Enter the room code as a 5-digit number.",
  "zh": "请输入5位数字的口令。",
  "ar": "أدخل كلمة الغرفة كرقم من 5 خانات.",
  "it": "Inserisci il codice stanza come numero di 5 cifre.",
  "ru": "Введите код комнаты как 5-значное число."
 },
 "その番号の部屋は見つかりませんでした。番号が違うか、10分の有効期限が切れています。": {
  "en": "No room with that number was found. The number may be wrong, or its 10 minutes may be up.",
  "zh": "找不到该号码的房间。号码可能不对，或者10分钟有效期已过。",
  "ar": "لم يتم العثور على غرفة بهذا الرقم. قد يكون الرقم خاطئًا أو انتهت مدة 10 دقائق.",
  "it": "Nessuna stanza trovata con quel numero. Il numero potrebbe essere sbagliato o i 10 minuti scaduti.",
  "ru": "Комната с таким номером не найдена. Номер может быть неверным, или его 10 минут истекли."
 },
 "試す回数が多すぎます。少し待ってからもう一度どうぞ。": {
  "en": "Too many tries. Please wait a little and try again.",
  "zh": "尝试次数过多。请稍等一会儿再试。",
  "ar": "محاولات كثيرة جدًا. انتظر قليلًا وحاول مرة أخرى.",
  "it": "Troppi tentativi. Aspetta un po' e riprova.",
  "ru": "Слишком много попыток. Подождите немного и попробуйте снова."
 },
 "通信できませんでした。ネット接続を確かめてください。": {
  "en": "Could not reach the network. Check your internet connection.",
  "zh": "无法联网。请检查网络连接。",
  "ar": "تعذر الوصول إلى الشبكة. تحقق من اتصال الإنترنت.",
  "it": "Impossibile raggiungere la rete. Controlla la connessione internet.",
  "ru": "Не удалось выйти в сеть. Проверьте подключение к интернету."
 },
 "合言葉の有効期限が切れました。もう一度作り直してください。": {
  "en": "The room code has expired. Please create a new one.",
  "zh": "口令已过期。请重新创建一个。",
  "ar": "انتهت صلاحية كلمة الغرفة. أنشئ واحدة جديدة.",
  "it": "Il codice stanza è scaduto. Creane uno nuovo.",
  "ru": "Срок действия кода комнаты истёк. Создайте новый."
 },
 "詳細設定（ふだんは使いません）": {
  "en": "Advanced settings (rarely needed)",
  "zh": "详细设置（平时用不到）",
  "ar": "إعدادات متقدمة (نادرًا ما تحتاجها)",
  "it": "Impostazioni avanzate (di solito non servono)",
  "ru": "Расширенные настройки (обычно не нужны)"
 },
 "コードでつなぐ（非常用です）": {
  "en": "Connect with codes (emergency fallback)",
  "zh": "用代码连接（紧急备用）",
  "ar": "الاتصال بالرموز (طوارئ فقط)",
  "it": "Connessione con codici (solo emergenza)",
  "ru": "Подключение по кодам (аварийный вариант)"
 },
 "コードを読み取れませんでした。相手から受け取ったコードを、そのまま全部貼ってください。": {
  "en": "That code could not be read. Paste the whole code you received, exactly as it is.",
  "zh": "无法读取该代码。请将收到的代码完整地原样粘贴。",
  "ar": "تعذرت قراءة ذلك الرمز. الصق الرمز الذي استلمته كاملًا كما هو.",
  "it": "Impossibile leggere quel codice. Incolla l'intero codice ricevuto, così com'è.",
  "ru": "Не удалось прочитать этот код. Вставьте весь полученный код целиком, как есть."
 },
 "これは応答コードではなく、接続コードのようです。相手が作った応答コードを貼ってください。": {
  "en": "This looks like a connection code, not an answer code. Paste the answer code the other person created.",
  "zh": "这似乎是连接代码而不是应答代码。请粘贴对方生成的应答代码。",
  "ar": "يبدو أن هذا رمز اتصال وليس رمز رد. الصق رمز الرد الذي أنشأه الطرف الآخر.",
  "it": "Questo sembra un codice di connessione, non di risposta. Incolla il codice di risposta creato dall'altra persona.",
  "ru": "Это похоже на код подключения, а не код ответа. Вставьте код ответа, созданный другим человеком."
 },
 "これは接続コードではなく応答コードのようです。相手に接続コードを作ってもらってください。": {
  "en": "This looks like an answer code, not a connection code. Ask the other person to create a connection code.",
  "zh": "这似乎是应答代码而不是连接代码。请让对方生成连接代码。",
  "ar": "يبدو أن هذا رمز رد وليس رمز اتصال. اطلب من الطرف الآخر إنشاء رمز اتصال.",
  "it": "Questo sembra un codice di risposta, non di connessione. Chiedi all'altra persona di creare un codice di connessione.",
  "ru": "Это похоже на код ответа, а не код подключения. Попросите другого человека создать код подключения."
 },
 "コードは読み取れましたが、接続を始められませんでした。お互いにコードを作り直して、もう一度試してください。": {
  "en": "The code was read, but the connection could not be started. Both of you should create fresh codes and try again.",
  "zh": "代码已读取，但无法开始连接。请双方重新生成代码后再试。",
  "ar": "تمت قراءة الرمز، لكن تعذر بدء الاتصال. على كل منكما إنشاء رموز جديدة والمحاولة مرة أخرى.",
  "it": "Il codice è stato letto, ma la connessione non è potuta partire. Create entrambi codici nuovi e riprovate.",
  "ru": "Код прочитан, но начать подключение не удалось. Создайте оба новые коды и попробуйте снова."
 },
 "保存中…": {
  "en": "Saving…",
  "zh": "正在保存…",
  "ar": "جارٍ الحفظ…",
  "it": "Salvataggio…",
  "ru": "Сохранение…"
 },
 "保存に失敗しました": {
  "en": "Could not save the file",
  "zh": "保存失败",
  "ar": "تعذر حفظ الملف",
  "it": "Impossibile salvare il file",
  "ru": "Не удалось сохранить файл"
 },
 "フォルダ「{dir}」に保存しました": {
  "en": "Saved to the folder “{dir}”",
  "zh": "已保存到文件夹「{dir}」",
  "ar": "تم الحفظ في المجلد «{dir}»",
  "it": "Salvato nella cartella «{dir}»",
  "ru": "Сохранено в папку «{dir}»"
 },
 "通常のダウンロードで保存しました": {
  "en": "Saved as a regular download",
  "zh": "已通过普通下载保存",
  "ar": "تم الحفظ كتنزيل عادي",
  "it": "Salvato come download normale",
  "ru": "Сохранено как обычная загрузка"
 },
 "通常のダウンロードで保存しました（保存先フォルダ未設定）": {
  "en": "Saved as a regular download (no save folder set)",
  "zh": "已通过普通下载保存（未设置保存文件夹）",
  "ar": "تم الحفظ كتنزيل عادي (لم يتم تعيين مجلد الحفظ)",
  "it": "Salvato come download normale (nessuna cartella di salvataggio impostata)",
  "ru": "Сохранено как обычная загрузка (папка сохранения не задана)"
 },
 "通常のダウンロードで保存しました（フォルダの書き込み権限なし）": {
  "en": "Saved as a regular download (no write permission for the folder)",
  "zh": "已通过普通下载保存（无文件夹写入权限）",
  "ar": "تم الحفظ كتنزيل عادي (لا توجد إذن كتابة للمجلد)",
  "it": "Salvato come download normale (nessun permesso di scrittura per la cartella)",
  "ru": "Сохранено как обычная загрузка (нет разрешения на запись в папку)"
 },
 "通常のダウンロードで保存しました（フォルダへの書き込みに失敗）": {
  "en": "Saved as a regular download (writing to the folder failed)",
  "zh": "已通过普通下载保存（写入文件夹失败）",
  "ar": "تم الحفظ كتنزيل عادي (فشلت الكتابة إلى المجلد)",
  "it": "Salvato come download normale (scrittura nella cartella non riuscita)",
  "ru": "Сохранено как обычная загрузка (не удалось записать в папку)"
 },
 "仮想ファイル「ダウンロード」にも保存": {
  "en": "Also saved to “Downloads” in the virtual files",
  "zh": "同时保存到虚拟文件的「下载」中",
  "ar": "تم الحفظ أيضًا في «التنزيلات» في الملفات الافتراضية",
  "it": "Salvato anche in «Download» nei file virtuali",
  "ru": "Также сохранено в «Загрузки» виртуальных файлов"
 }
};

registerDict(dict);
export default dict;
