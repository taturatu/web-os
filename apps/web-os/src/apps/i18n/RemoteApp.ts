// Dictionary (scope: RemoteApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "リモート接続": { "en": "Remote connection", "zh": "远程连接", "ar": "الاتصال عن بُعد", "it": "Connessione remota", "ru": "Удалённое подключение" },
 "VNC接続": { "en": "VNC connection", "zh": "VNC 连接", "ar": "اتصال VNC", "it": "Connessione VNC", "ru": "Подключение VNC" },
 "SSH（WebSSH）": { "en": "SSH (WebSSH)", "zh": "SSH（WebSSH）", "ar": "SSH (WebSSH)", "it": "SSH (WebSSH)", "ru": "SSH (WebSSH)" },
 "接続プロファイル": { "en": "Connection profiles", "zh": "连接配置", "ar": "ملفات الاتصال", "it": "Profili di connessione", "ru": "Профили подключения" },
 "プロファイルがまだありません。下のフォームから追加してください。": { "en": "No profiles yet. Add one from the form below.", "zh": "还没有配置。请通过下方表单添加。", "ar": "لا توجد ملفات بعد. أضف واحدًا من النموذج أدناه.", "it": "Nessun profilo. Aggiungine uno con il modulo qui sotto.", "ru": "Профилей пока нет. Добавьте один с помощью формы ниже." },
 "表示名": { "en": "Display name", "zh": "显示名称", "ar": "الاسم المعروض", "it": "Nome visualizzato", "ru": "Отображаемое имя" },
 "接続先URL（ws:// または wss://）": { "en": "Destination URL (ws:// or wss://)", "zh": "目标 URL（ws:// 或 wss://）", "ar": "عنوان URL الوجهة (ws:// أو wss://)", "it": "URL di destinazione (ws:// o wss://)", "ru": "URL назначения (ws:// или wss://)" },
 "保存": { "en": "Save", "zh": "保存", "ar": "حفظ", "it": "Salva", "ru": "Сохранить" },
 "削除": { "en": "Delete", "zh": "删除", "ar": "حذف", "it": "Elimina", "ru": "Удалить" },
 "接続": { "en": "Connect", "zh": "连接", "ar": "اتصال", "it": "Connetti", "ru": "Подключить" },
 "切断": { "en": "Disconnect", "zh": "断开", "ar": "قطع الاتصال", "it": "Disconnetti", "ru": "Отключить" },
 "再接続": { "en": "Reconnect", "zh": "重新连接", "ar": "إعادة الاتصال", "it": "Riconnetti", "ru": "Переподключить" },
 "画面に合わせる": { "en": "Fit to screen", "zh": "适应屏幕", "ar": "ملاءمة الشاشة", "it": "Adatta allo schermo", "ru": "По размеру экрана" },
 "接続中…": { "en": "Connecting…", "zh": "连接中…", "ar": "جارٍ الاتصال…", "it": "Connessione…", "ru": "Подключение…" },
 "接続しました": { "en": "Connected", "zh": "已连接", "ar": "تم الاتصال", "it": "Connesso", "ru": "Подключено" },
 "切断しました": { "en": "Disconnected", "zh": "已断开", "ar": "تم قطع الاتصال", "it": "Disconnesso", "ru": "Отключено" },
 "接続に失敗しました": { "en": "Connection failed", "zh": "连接失败", "ar": "فشل الاتصال", "it": "Connessione non riuscita", "ru": "Не удалось подключиться" },
 "パスワードが必要です": { "en": "Password required", "zh": "需要密码", "ar": "كلمة المرور مطلوبة", "it": "Password richiesta", "ru": "Требуется пароль" },
 "パスワード": { "en": "Password", "zh": "密码", "ar": "كلمة المرور", "it": "Password", "ru": "Пароль" },
 "送信": { "en": "Submit", "zh": "提交", "ar": "إرسال", "it": "Invia", "ru": "Отправить" },
 "キャンセル": { "en": "Cancel", "zh": "取消", "ar": "إلغاء", "it": "Annulla", "ru": "Отмена" },
 "表示名とURLを入力してください": { "en": "Enter a display name and a URL", "zh": "请输入显示名称和 URL", "ar": "أدخل الاسم المعروض وعنوان URL", "it": "Inserisci un nome visualizzato e un URL", "ru": "Введите отображаемое имя и URL" },
 "ws:// または wss:// で始まるURLを入力してください": { "en": "Enter a URL starting with ws:// or wss://", "zh": "请输入以 ws:// 或 wss:// 开头的 URL", "ar": "أدخل عنوان URL يبدأ بـ ws:// أو wss://", "it": "Inserisci un URL che inizia con ws:// o wss://", "ru": "Введите URL, начинающийся с ws:// или wss://" },
 "VNCサーバーへ直接は接続できません。websockify などのWebSocket中継経由のURLを指定してください。": { "en": "You cannot connect to a VNC server directly. Specify a URL routed through a WebSocket relay such as websockify.", "zh": "无法直接连接到 VNC 服务器。请指定通过 websockify 等 WebSocket 中继的 URL。", "ar": "لا يمكنك الاتصال بخادم VNC مباشرة. حدّد عنوان URL يمر عبر مرحّل WebSocket مثل websockify.", "it": "Non puoi connetterti direttamente a un server VNC. Indica un URL che passa da un relay WebSocket come websockify.", "ru": "Нельзя подключиться к VNC-серверу напрямую. Укажите URL через WebSocket-реле, например websockify." },
 "Ctrl+Alt+Del を送る": { "en": "Send Ctrl+Alt+Del", "zh": "发送 Ctrl+Alt+Del", "ar": "إرسال Ctrl+Alt+Del", "it": "Invia Ctrl+Alt+Del", "ru": "Отправить Ctrl+Alt+Del" },
 "SSHについて": { "en": "About SSH", "zh": "关于 SSH", "ar": "حول SSH", "it": "Informazioni su SSH", "ru": "Об SSH" },
 "ブラウザだけではSSHプロトコルを直接扱えないため、SSH接続には別途WebSSHゲートウェイが必要です。ご自身で用意したゲートウェイのURLを入力すると、このタブ内に表示します。": { "en": "A browser alone cannot speak the SSH protocol directly, so SSH connections require a separate WebSSH gateway. Enter the URL of a gateway you provide and it will be shown inside this tab.", "zh": "浏览器本身无法直接处理 SSH 协议，因此 SSH 连接需要单独的 WebSSH 网关。输入您自备网关的 URL 后，将在此标签页内显示。", "ar": "لا يستطيع المتصفح وحده التحدث ببروتوكول SSH مباشرة، لذا تتطلب اتصالات SSH بوابة WebSSH منفصلة. أدخل عنوان URL لبوابة توفرها أنت وسيتم عرضها داخل علامة التبويب هذه.", "it": "Un browser da solo non può parlare direttamente il protocollo SSH, quindi le connessioni SSH richiedono un gateway WebSSH separato. Inserisci l'URL di un gateway fornito da te e verrà mostrato in questa scheda.", "ru": "Браузер сам по себе не может напрямую работать с протоколом SSH, поэтому для SSH-подключений нужен отдельный шлюз WebSSH. Введите URL предоставленного вами шлюза, и он откроется внутри этой вкладки." },
 "ゲートウェイURL（https://…）": { "en": "Gateway URL (https://…)", "zh": "网关 URL（https://…）", "ar": "عنوان URL للبوابة (https://…)", "it": "URL del gateway (https://…)", "ru": "URL шлюза (https://…)" },
 "開く": { "en": "Open", "zh": "打开", "ar": "فتح", "it": "Apri", "ru": "Открыть" },
 "閉じる": { "en": "Close", "zh": "关闭", "ar": "إغلاق", "it": "Chiudi", "ru": "Закрыть" },
 "https:// で始まるURLを入力してください": { "en": "Enter a URL starting with https://", "zh": "请输入以 https:// 开头的 URL", "ar": "أدخل عنوان URL يبدأ بـ https://", "it": "Inserisci un URL che inizia con https://", "ru": "Введите URL, начинающийся с https://" }
};

registerDict(dict);
export default dict;
