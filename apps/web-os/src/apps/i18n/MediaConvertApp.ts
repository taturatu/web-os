// Dictionary (scope: MediaConvertApp). Keys are the Japanese source strings,
// following the same convention as the other app dictionaries.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "メディア変換スタジオ": {
  "en": "Media Convert Studio",
  "zh": "媒体转换工作室",
  "ar": "استوديو تحويل الوسائط",
  "it": "Studio di conversione media",
  "ru": "Студия конвертации медиа"
 },
 "ブラウザ標準機能だけで画像・音声・動画を変換します。ファイルは外部に送信されません。": {
  "en": "Convert images, audio and video using only built-in browser features. Your files are never sent anywhere.",
  "zh": "仅使用浏览器内置功能转换图像、音频和视频。文件不会发送到任何地方。",
  "ar": "حوّل الصور والصوت والفيديو باستخدام ميزات المتصفح المدمجة فقط. لا تُرسل ملفاتك إلى أي مكان أبدًا.",
  "it": "Converti immagini, audio e video usando solo le funzioni integrate del browser. I tuoi file non vengono mai inviati da nessuna parte.",
  "ru": "Конвертируйте изображения, аудио и видео только встроенными средствами браузера. Ваши файлы никуда не отправляются."
 },
 "画像": {
  "en": "Image",
  "zh": "图像",
  "ar": "صورة",
  "it": "Immagine",
  "ru": "Изображение"
 },
 "音声": {
  "en": "Audio",
  "zh": "音频",
  "ar": "صوت",
  "it": "Audio",
  "ru": "Аудио"
 },
 "動画": {
  "en": "Video",
  "zh": "视频",
  "ar": "فيديو",
  "it": "Video",
  "ru": "Видео"
 },
 "ここにファイルをドロップ、またはクリックして選択": {
  "en": "Drop files here, or click to choose",
  "zh": "将文件拖放到此处，或点击选择",
  "ar": "أسقط الملفات هنا، أو انقر للاختيار",
  "it": "Trascina i file qui, o fai clic per scegliere",
  "ru": "Перетащите файлы сюда или нажмите, чтобы выбрать"
 },
 "対応形式はブラウザが読み込めるものに限ります": {
  "en": "Only formats your browser can read are supported",
  "zh": "仅支持浏览器可读取的格式",
  "ar": "يتم دعم التنسيقات التي يمكن لمتصفحك قراءتها فقط",
  "it": "Sono supportati solo i formati che il browser può leggere",
  "ru": "Поддерживаются только форматы, которые может прочитать ваш браузер"
 },
 "出力形式": {
  "en": "Output format",
  "zh": "输出格式",
  "ar": "تنسيق الإخراج",
  "it": "Formato di output",
  "ru": "Формат вывода"
 },
 "幅（px、0で元のサイズ）": {
  "en": "Width (px, 0 = original size)",
  "zh": "宽度（px，0 为原始尺寸）",
  "ar": "العرض (بكسل، 0 = الحجم الأصلي)",
  "it": "Larghezza (px, 0 = dimensione originale)",
  "ru": "Ширина (px, 0 = исходный размер)"
 },
 "品質": {
  "en": "Quality",
  "zh": "质量",
  "ar": "الجودة",
  "it": "Qualità",
  "ru": "Качество"
 },
 "すべて変換": {
  "en": "Convert all",
  "zh": "全部转换",
  "ar": "تحويل الكل",
  "it": "Converti tutto",
  "ru": "Конвертировать всё"
 },
 "クリア": {
  "en": "Clear",
  "zh": "清除",
  "ar": "مسح",
  "it": "Cancella",
  "ru": "Очистить"
 },
 "変換": {
  "en": "Convert",
  "zh": "转换",
  "ar": "تحويل",
  "it": "Converti",
  "ru": "Конвертировать"
 },
 "ダウンロード": {
  "en": "Download",
  "zh": "下载",
  "ar": "تنزيل",
  "it": "Scarica",
  "ru": "Скачать"
 },
 "変換前": {
  "en": "Before",
  "zh": "转换前",
  "ar": "قبل",
  "it": "Prima",
  "ru": "До"
 },
 "変換後": {
  "en": "After",
  "zh": "转换后",
  "ar": "بعد",
  "it": "Dopo",
  "ru": "После"
 },
 "読み込みに失敗しました": {
  "en": "Failed to load the file",
  "zh": "文件加载失败",
  "ar": "فشل تحميل الملف",
  "it": "Impossibile caricare il file",
  "ru": "Не удалось загрузить файл"
 },
 "変換に失敗しました": {
  "en": "Conversion failed",
  "zh": "转换失败",
  "ar": "فشل التحويل",
  "it": "Conversione non riuscita",
  "ru": "Конвертация не удалась"
 },
 "ファイルを選択してください": {
  "en": "Please choose a file",
  "zh": "请选择文件",
  "ar": "يرجى اختيار ملف",
  "it": "Scegli un file",
  "ru": "Выберите файл"
 },
 "デコード中…": {
  "en": "Decoding…",
  "zh": "正在解码…",
  "ar": "جارٍ فك الترميز…",
  "it": "Decodifica…",
  "ru": "Декодирование…"
 },
 "デコードに失敗しました。ブラウザが対応していない形式の可能性があります。": {
  "en": "Decoding failed. The format may not be supported by your browser.",
  "zh": "解码失败。该格式可能不受浏览器支持。",
  "ar": "فشل فك الترميز. قد لا يكون التنسيق مدعومًا في متصفحك.",
  "it": "Decodifica non riuscita. Il formato potrebbe non essere supportato dal browser.",
  "ru": "Декодирование не удалось. Возможно, формат не поддерживается вашим браузером."
 },
 "長さ": {
  "en": "Duration",
  "zh": "时长",
  "ar": "المدة",
  "it": "Durata",
  "ru": "Длительность"
 },
 "秒": {
  "en": "s",
  "zh": "秒",
  "ar": "ث",
  "it": "s",
  "ru": "с"
 },
 "チャンネル": {
  "en": "Channels",
  "zh": "声道",
  "ar": "القنوات",
  "it": "Canali",
  "ru": "Каналы"
 },
 "サンプルレート": {
  "en": "Sample rate",
  "zh": "采样率",
  "ar": "معدل العينة",
  "it": "Frequenza di campionamento",
  "ru": "Частота дискретизации"
 },
 "開始（秒）": {
  "en": "Start (sec)",
  "zh": "开始（秒）",
  "ar": "البداية (ث)",
  "it": "Inizio (sec)",
  "ru": "Начало (сек)"
 },
 "終了（秒）": {
  "en": "End (sec)",
  "zh": "结束（秒）",
  "ar": "النهاية (ث)",
  "it": "Fine (sec)",
  "ru": "Конец (сек)"
 },
 "WAVで書き出す": {
  "en": "Export as WAV",
  "zh": "导出为 WAV",
  "ar": "تصدير بصيغة WAV",
  "it": "Esporta come WAV",
  "ru": "Экспорт в WAV"
 },
 "解像度": {
  "en": "Resolution",
  "zh": "分辨率",
  "ar": "الدقة",
  "it": "Risoluzione",
  "ru": "Разрешение"
 },
 "切り出す時刻（秒）": {
  "en": "Capture time (sec)",
  "zh": "截取时刻（秒）",
  "ar": "وقت الالتقاط (ث)",
  "it": "Istante di cattura (sec)",
  "ru": "Время захвата (сек)"
 },
 "フレームを切り出す": {
  "en": "Capture frame",
  "zh": "截取帧",
  "ar": "التقاط إطار",
  "it": "Cattura fotogramma",
  "ru": "Захватить кадр"
 },
 "音声だけをWAVで取り出す": {
  "en": "Extract audio only as WAV",
  "zh": "仅提取音频为 WAV",
  "ar": "استخراج الصوت فقط بصيغة WAV",
  "it": "Estrai solo l'audio come WAV",
  "ru": "Извлечь только аудио в WAV"
 },
 "音声の取り出しに失敗しました。この動画の音声はブラウザでデコードできませんでした。": {
  "en": "Audio extraction failed. This video's audio could not be decoded by the browser.",
  "zh": "音频提取失败。浏览器无法解码此视频的音频。",
  "ar": "فشل استخراج الصوت. تعذّر على المتصفح فك ترميز صوت هذا الفيديو.",
  "it": "Estrazione audio non riuscita. Il browser non è riuscito a decodificare l'audio di questo video.",
  "ru": "Извлечение аудио не удалось. Браузер не смог декодировать аудио этого видео."
 }
};

registerDict(dict);
export default dict;
