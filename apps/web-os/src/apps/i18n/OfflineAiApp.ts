// Dictionary (scope: OfflineAiApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "オフラインAI": { "en": "Offline AI", "zh": "离线 AI", "ar": "ذكاء اصطناعي دون اتصال", "it": "IA offline", "ru": "Офлайн-ИИ" },
 "端末内（WebGPU）で動くLLMチャットです。会話は外部サーバーへ送信されません。": { "en": "An LLM chat that runs on this device (WebGPU). Conversations are never sent to an external server.", "zh": "在本设备上（WebGPU）运行的 LLM 聊天。对话不会发送到外部服务器。", "ar": "محادثة LLM تعمل على هذا الجهاز (WebGPU). لا تُرسل المحادثات أبدًا إلى خادم خارجي.", "it": "Una chat LLM che gira su questo dispositivo (WebGPU). Le conversazioni non vengono mai inviate a un server esterno.", "ru": "LLM-чат, работающий на этом устройстве (WebGPU). Диалоги никогда не отправляются на внешний сервер." },
 "WebGPUに対応していないため、この端末・ブラウザではオフラインAIを使えません。": { "en": "WebGPU is not supported, so offline AI cannot be used on this device/browser.", "zh": "由于不支持 WebGPU，此设备/浏览器无法使用离线 AI。", "ar": "WebGPU غير مدعوم، لذا لا يمكن استخدام الذكاء الاصطناعي دون اتصال على هذا الجهاز/المتصفح.", "it": "WebGPU non è supportato, quindi l'IA offline non può essere usata su questo dispositivo/browser.", "ru": "WebGPU не поддерживается, поэтому офлайн-ИИ нельзя использовать на этом устройстве/в этом браузере." },
 "理由: {reason}": { "en": "Reason: {reason}", "zh": "原因：{reason}", "ar": "السبب: {reason}", "it": "Motivo: {reason}", "ru": "Причина: {reason}" },
 "WebGPUアダプタが見つかりませんでした": { "en": "No WebGPU adapter was found", "zh": "未找到 WebGPU 适配器", "ar": "لم يتم العثور على محول WebGPU", "it": "Nessun adattatore WebGPU trovato", "ru": "Адаптер WebGPU не найден" },
 "モデル": { "en": "Model", "zh": "模型", "ar": "النموذج", "it": "Modello", "ru": "Модель" },
 "容量の目安: 約{size}": { "en": "Approx. size: {size}", "zh": "容量参考：约 {size}", "ar": "الحجم التقريبي: {size}", "it": "Dimensione indicativa: circa {size}", "ru": "Примерный размер: {size}" },
 "初回はモデルをインターネットからダウンロードし、ブラウザにキャッシュされます。2回目以降はダウンロードなしで、オフラインでも使えます。": { "en": "On first use the model is downloaded from the internet and cached in the browser. After that it works without downloading, even offline.", "zh": "首次使用时会从互联网下载模型并缓存在浏览器中。此后无需下载，离线也能使用。", "ar": "عند أول استخدام يتم تنزيل النموذج من الإنترنت وتخزينه مؤقتًا في المتصفح. بعد ذلك يعمل دون تنزيل، حتى دون اتصال.", "it": "Al primo utilizzo il modello viene scaricato da internet e memorizzato nella cache del browser. In seguito funziona senza scaricare, anche offline.", "ru": "При первом использовании модель загружается из интернета и кэшируется в браузере. После этого она работает без загрузки, даже офлайн." },
 "キャッシュ済み": { "en": "Cached", "zh": "已缓存", "ar": "مخزّن مؤقتًا", "it": "In cache", "ru": "В кэше" },
 "読み込む": { "en": "Load", "zh": "加载", "ar": "تحميل", "it": "Carica", "ru": "Загрузить" },
 "読み込み中…": { "en": "Loading…", "zh": "加载中…", "ar": "جارٍ التحميل…", "it": "Caricamento…", "ru": "Загрузка…" },
 "読み込み完了。メッセージを送れます。": { "en": "Loaded. You can send messages now.", "zh": "加载完成。可以发送消息了。", "ar": "تم التحميل. يمكنك إرسال الرسائل الآن.", "it": "Caricamento completato. Ora puoi inviare messaggi.", "ru": "Загрузка завершена. Можно отправлять сообщения." },
 "読み込みに失敗しました: {error}": { "en": "Loading failed: {error}", "zh": "加载失败：{error}", "ar": "فشل التحميل: {error}", "it": "Caricamento non riuscito: {error}", "ru": "Не удалось загрузить: {error}" },
 "生成に失敗しました: {error}": { "en": "Generation failed: {error}", "zh": "生成失败：{error}", "ar": "فشل الإنشاء: {error}", "it": "Generazione non riuscita: {error}", "ru": "Не удалось сгенерировать: {error}" },
 "モデルを読み込んでください": { "en": "Load a model first", "zh": "请先加载模型", "ar": "حمّل نموذجًا أولًا", "it": "Carica prima un modello", "ru": "Сначала загрузите модель" },
 "メッセージを入力…": { "en": "Type a message…", "zh": "输入消息…", "ar": "اكتب رسالة…", "it": "Scrivi un messaggio…", "ru": "Введите сообщение…" },
 "送信": { "en": "Send", "zh": "发送", "ar": "إرسال", "it": "Invia", "ru": "Отправить" },
 "停止": { "en": "Stop", "zh": "停止", "ar": "إيقاف", "it": "Ferma", "ru": "Стоп" },
 "会話をクリア": { "en": "Clear conversation", "zh": "清空对话", "ar": "مسح المحادثة", "it": "Cancella conversazione", "ru": "Очистить диалог" },
 "モデルのキャッシュを削除（約{size}）": { "en": "Delete model cache ({size})", "zh": "删除模型缓存（约 {size}）", "ar": "حذف ذاكرة النموذج (نحو {size})", "it": "Elimina cache del modello (circa {size})", "ru": "Удалить кэш модели (ок. {size})" },
 "削除中…": { "en": "Deleting…", "zh": "删除中…", "ar": "جارٍ الحذف…", "it": "Eliminazione…", "ru": "Удаление…" },
 "このモデルのダウンロード済みデータ（約{size}）をブラウザのキャッシュから削除します": { "en": "Removes this model's downloaded data (approx. {size}) from the browser cache", "zh": "从浏览器缓存中删除此模型已下载的数据（约 {size}）", "ar": "يحذف بيانات هذا النموذج المنزّلة (نحو {size}) من ذاكرة المتصفح المؤقتة", "it": "Rimuove i dati scaricati di questo modello (circa {size}) dalla cache del browser", "ru": "Удаляет загруженные данные этой модели (ок. {size}) из кэша браузера" },
 "生成中…": { "en": "Generating…", "zh": "生成中…", "ar": "جارٍ الإنشاء…", "it": "Generazione…", "ru": "Генерация…" },
 "あなた": { "en": "You", "zh": "你", "ar": "أنت", "it": "Tu", "ru": "Вы" },
 "コピー": { "en": "Copy", "zh": "复制", "ar": "نسخ", "it": "Copia", "ru": "Копировать" },
 "コピー済み": { "en": "Copied", "zh": "已复制", "ar": "تم النسخ", "it": "Copiato", "ru": "Скопировано" },
 "↻ 再生成": { "en": "↻ Regenerate", "zh": "↻ 重新生成", "ar": "↻ إعادة إنشاء", "it": "↻ Rigenera", "ru": "↻ Сгенерировать заново" },
 "最後の質問への返答を作り直します": { "en": "Regenerate the reply to the last question", "zh": "重新生成对最后一个问题的回复", "ar": "إعادة إنشاء الرد على السؤال الأخير", "it": "Rigenera la risposta all'ultima domanda", "ru": "Сгенерировать ответ на последний вопрос заново" },
 "たとえば、こんな質問から始められます（タップで送信）:": { "en": "For example, start with a question like these (tap to send):", "zh": "例如，可以从这样的问题开始（点按发送）：", "ar": "على سبيل المثال، ابدأ بسؤال مثل هذه (انقر للإرسال):", "it": "Ad esempio, inizia con una domanda come queste (tocca per inviare):", "ru": "Например, начните с такого вопроса (нажмите, чтобы отправить):" },
 "自己紹介を短くして": { "en": "Introduce yourself briefly", "zh": "简单介绍一下你自己", "ar": "عرّف بنفسك باختصار", "it": "Presentati brevemente", "ru": "Кратко представься" },
 "俳句をひとつ作って": { "en": "Write a haiku", "zh": "写一首俳句", "ar": "اكتب قصيدة هايكو", "it": "Scrivi un haiku", "ru": "Сочини одно хайку" },
 "今日の献立のアイデアを3つ教えて": { "en": "Give me 3 ideas for today's menu", "zh": "给我3个今天的菜单想法", "ar": "أعطني 3 أفكار لقائمة طعام اليوم", "it": "Dammi 3 idee per il menu di oggi", "ru": "Дай 3 идеи для сегодняшнего меню" }
};

registerDict(dict);
export default dict;
