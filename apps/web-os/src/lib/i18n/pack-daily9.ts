// Dictionary (scope: pack-daily9). Hand-written alongside packs/daily9.tsx.
import { registerDict, type Dict } from "../../lib/i18n";

const dict: Dict = {
 "コピーしました": { "en": "Copied", "zh": "已复制", "ar": "تم النسخ", "it": "Copiato", "ru": "Скопировано"  },
 "速読トレーナー": {"ar":"مدرب القراءة السريعة","en":"Speed Reading Trainer","it":"Allenatore di lettura veloce","ru":"Тренажёр скорочтения","zh":"速读训练器"},
 "言葉を1つずつ高速表示して読む速さを鍛える": {"ar":"اعرض الكلمات بسرعة واحدة تلو الأخرى لتدريب سرعة القراءة","en":"Flash words one at a time to train reading speed","it":"Mostra le parole una alla volta per allenare la velocità di lettura","ru":"Показывайте слова по одному на высокой скорости и тренируйте скорость чтения","zh":"逐个快速显示词语，训练阅读速度"},
 "文章を貼り付けると、言葉が1つずつ（または数語ずつ）画面中央に表示されます。速度（WPM）と表示する語数、文字サイズを調整でき、読み終えると所要時間と統計を表示します。設定と文章はこの端末に保存されます。": {"ar":"الصق نصًا فتظهر كلماته واحدة تلو الأخرى (أو بضع كلمات في المرة) في وسط الشاشة. يمكنك ضبط السرعة (كلمة/دقيقة) وعدد الكلمات المعروضة وحجم الخط؛ وعند الانتهاء يُعرض الوقت المستغرق والإحصاءات. تُحفظ الإعدادات والنص على هذا الجهاز.","en":"Paste a text and its words appear one at a time (or a few at a time) in the center of the screen. You can adjust the speed (WPM), the chunk size and the font size; when you finish, the elapsed time and statistics are shown. Settings and text are stored on this device.","it":"Incolla un testo e le sue parole appaiono una alla volta (o poche alla volta) al centro dello schermo. Puoi regolare la velocità (WPM), il numero di parole mostrate e la dimensione del carattere; al termine vengono mostrati tempo impiegato e statistiche. Impostazioni e testo sono salvati su questo dispositivo.","ru":"Вставьте текст, и его слова будут появляться по одному (или по несколько) в центре экрана. Можно настроить скорость (слов/мин), размер порции и размер шрифта; по окончании показываются затраченное время и статистика. Настройки и текст хранятся на этом устройстве.","zh":"粘贴文本后，词语会逐个（或几个一组）显示在屏幕中央。可以调整速度（WPM）、每次显示的词数和字体大小；读完后会显示用时和统计信息。设置和文本保存在此设备上。"},
 "総語数": {"ar":"إجمالي الكلمات","en":"Total words","it":"Parole totali","ru":"Всего слов","zh":"总词数"},
 "速度": {
  "en": "Speed",
  "zh": "速度",
  "ar": "السرعة",
  "it": "Velocità",
  "ru": "Скорость"
  },
 "進み具合": {
  "en": "Progress",
  "zh": "进度",
  "ar": "التقدم",
  "it": "Avanzamento",
  "ru": "Прогресс"
  },
 "読了目安": {"ar":"الوقت التقديري","en":"Est. time","it":"Tempo stimato","ru":"Оценка времени","zh":"预计用时"},
 "秒": {
  "ar": " ثانية",
  "en": " sec",
  "it": " sec",
  "ru": " сек",
  "zh": "秒"
  },
 "下の欄に文章を貼り付けて「読み込む」を押してください。": {"ar":"الصق نصًا أدناه واضغط «تحميل».","en":"Paste a text below and press “Load”.","it":"Incolla un testo qui sotto e premi «Carica».","ru":"Вставьте текст ниже и нажмите «Загрузить».","zh":"请在下方粘贴文本并点击“加载”。"},
 "読み終わりました": {"ar":"انتهت القراءة","en":"Finished reading","it":"Lettura completata","ru":"Чтение завершено","zh":"读完了"},
 "語": {
  "en": " words",
  "zh": "个词",
  "ar": " كلمة",
  "it": " parole",
  "ru": " слов"
  },
 "所要時間": {"ar":"الوقت المستغرق","en":"Elapsed","it":"Tempo impiegato","ru":"Затраченное время","zh":"用时"},
 "設定速度": {"ar":"السرعة المضبوطة","en":"Set speed","it":"Velocità impostata","ru":"Заданная скорость","zh":"设定速度"},
 "位置": {
  "en": "Position",
  "zh": "位置",
  "ar": "الموضع",
  "it": "Posizione",
  "ru": "Положение"
  },
 "一時停止": {
  "en": "Pause",
  "zh": "暂停",
  "ar": "إيقاف مؤقت",
  "it": "Pausa",
  "ru": "Пауза"
  },
 "再生": {
  "en": "Play",
  "zh": "播放",
  "ar": "تشغيل",
  "it": "Riproduci",
  "ru": "Играть"
  },
 "最初から": {
  "en": "Start Over",
  "zh": "从头开始",
  "ar": "من البداية",
  "it": "Da Capo",
  "ru": "Сначала"
  },
 "速度（WPM）": {"ar":"السرعة (كلمة/دقيقة)","en":"Speed (WPM)","it":"Velocità (WPM)","ru":"Скорость (слов/мин)","zh":"速度（WPM）"},
 "一度に表示する語数": {"ar":"الكلمات المعروضة دفعة واحدة","en":"Words shown at once","it":"Parole mostrate insieme","ru":"Слов за раз","zh":"每次显示的词数"},
 "文字サイズ": {
  "en": "Font size",
  "zh": "字号",
  "ar": "حجم الخط",
  "it": "Dimensione carattere",
  "ru": "Размер шрифта"
  },
 "文章を読み込む": {"ar":"تحميل نص","en":"Load a text","it":"Carica un testo","ru":"Загрузить текст","zh":"加载文本"},
 "読みたい文章を貼り付け（空白で区切られた言葉ごとに表示されます）": {"ar":"الصق النص الذي تريد قراءته (يُعرض كلمة كلمة مفصولة بمسافات)","en":"Paste the text you want to read (shown word by word, split by spaces)","it":"Incolla il testo da leggere (mostrato parola per parola, separato da spazi)","ru":"Вставьте текст для чтения (показывается по словам, разделённым пробелами)","zh":"粘贴想读的文本（按空格分隔逐词显示）"},
 "読み込む": {
  "en": "Load",
  "zh": "载入",
  "ar": "تحميل",
  "it": "Carica",
  "ru": "Загрузить"
  },
 "サンプル文章を使う": {"ar":"استخدام نص تجريبي","en":"Use sample text","it":"Usa testo di esempio","ru":"Использовать пример текста","zh":"使用示例文本"},
 "文章を消す": {"ar":"مسح النص","en":"Clear text","it":"Cancella testo","ru":"Очистить текст","zh":"清除文本"},
 "サンプルボード": {"ar":"لوحة تجريبية","en":"Sample board","it":"Bacheca di esempio","ru":"Пример доски","zh":"示例看板"},
 "新しいボード": {"ar":"لوحة جديدة","en":"New board","it":"Nuova bacheca","ru":"Новая доска","zh":"新看板"},
 "やること": {"ar":"للقيام به","en":"To do","it":"Da fare","ru":"К выполнению","zh":"待办"},
 "企画書を作る": {"ar":"إعداد مقترح","en":"Write a proposal","it":"Scrivere una proposta","ru":"Подготовить предложение","zh":"撰写企划书"},
 "買い物リストを確認": {"ar":"مراجعة قائمة التسوق","en":"Check the shopping list","it":"Controllare la lista della spesa","ru":"Проверить список покупок","zh":"确认购物清单"},
 "進行中": {"ar":"قيد التنفيذ","en":"In progress","it":"In corso","ru":"В работе","zh":"进行中"},
 "レポート作成": {"ar":"كتابة تقرير","en":"Writing a report","it":"Scrittura del rapporto","ru":"Написание отчёта","zh":"撰写报告"},
 "完了": {
  "en": "Done",
  "zh": "完成",
  "ar": "تم",
  "it": "Fatto",
  "ru": "Готово"
  },
 "取り込んだボード": {"ar":"لوحة مستوردة","en":"Imported board","it":"Bacheca importata","ru":"Импортированная доска","zh":"导入的看板"},
 "取り込みました": {
  "ar": "تم الاستيراد",
  "en": "Imported",
  "it": "Importato",
  "ru": "Импортировано",
  "zh": "已导入"
  },
 "取り込めませんでした。JSONの形式を確認してください。": {"ar":"تعذر الاستيراد. يرجى التحقق من تنسيق JSON.","en":"Could not import. Please check the JSON format.","it":"Impossibile importare. Controlla il formato JSON.","ru":"Не удалось импортировать. Проверьте формат JSON.","zh":"无法导入。请检查JSON格式。"},
 "カンバンボード": {"ar":"لوحة كانبان","en":"Kanban Board","it":"Bacheca Kanban","ru":"Канбан-доска","zh":"看板"},
 "列とカードで仕事の流れを見える化する": {"ar":"صوّر سير عملك بالأعمدة والبطاقات","en":"Visualize your workflow with columns and cards","it":"Visualizza il flusso di lavoro con colonne e schede","ru":"Визуализируйте рабочий процесс колонками и карточками","zh":"用列和卡片可视化工作流程"},
 "複数のボードを持ち、列（やること／進行中／完了など）の中でカードを進めます。カードには期限と色ラベルを付けられ、ボタンやドラッグで列の間を移動できます。ボードはJSONで書き出し・取り込みができます。データはこの端末に保存されます。": {"ar":"احتفظ بعدة لوحات وانقل البطاقات عبر الأعمدة (للقيام به / قيد التنفيذ / تم، إلخ). يمكن إضافة تواريخ استحقاق وملصقات ملونة إلى البطاقات، ونقلها بين الأعمدة بالأزرار أو بالسحب. يمكن تصدير اللوحات واستيرادها بصيغة JSON. تُحفظ البيانات على هذا الجهاز.","en":"Keep multiple boards and move cards through columns (To do / In progress / Done, etc.). Cards can have due dates and color labels, and can be moved between columns with buttons or by dragging. Boards can be exported and imported as JSON. Data is stored on this device.","it":"Tieni più bacheche e sposta le schede tra le colonne (Da fare / In corso / Fatto, ecc.). Le schede possono avere scadenze ed etichette colorate e si spostano tra le colonne con i pulsanti o trascinandole. Le bacheche si esportano e importano in JSON. I dati sono salvati su questo dispositivo.","ru":"Ведите несколько досок и перемещайте карточки по колонкам («К выполнению» / «В работе» / «Готово» и т. д.). Карточкам можно задавать сроки и цветные метки, перемещать их между колонками кнопками или перетаскиванием. Доски экспортируются и импортируются в JSON. Данные хранятся на этом устройстве.","zh":"可以拥有多个看板，在列（待办／进行中／已完成等）之间推进卡片。卡片可设置截止日期和颜色标签，可用按钮或拖动在列之间移动。看板可以JSON格式导出和导入。数据保存在此设备上。"},
 "ボード数": {"ar":"اللوحات","en":"Boards","it":"Bacheche","ru":"Доски","zh":"看板数"},
 "列の数": {"ar":"الأعمدة","en":"Columns","it":"Colonne","ru":"Колонки","zh":"列数"},
 "カード合計": {"ar":"إجمالي البطاقات","en":"Total cards","it":"Schede totali","ru":"Всего карточек","zh":"卡片总数"},
 "期限切れ": { "en": "Expired", "zh": "已过期", "ar": "منتهي", "it": "Scaduta", "ru": "Истекла"  },
 "ボードを作成": {"ar":"إنشاء لوحة","en":"Create a board","it":"Crea una bacheca","ru":"Создать доску","zh":"创建看板"},
 "ボード名": {"ar":"اسم اللوحة","en":"Board name","it":"Nome bacheca","ru":"Название доски","zh":"看板名称"},
 "空のボードを作成": {"ar":"إنشاء لوحة فارغة","en":"Create empty board","it":"Crea bacheca vuota","ru":"Создать пустую доску","zh":"创建空看板"},
 "サンプルボードを作成": {"ar":"إنشاء لوحة تجريبية","en":"Create sample board","it":"Crea bacheca di esempio","ru":"Создать пример доски","zh":"创建示例看板"},
 "このボードを削除しますか？": {"ar":"حذف هذه اللوحة؟","en":"Delete this board?","it":"Eliminare questa bacheca?","ru":"Удалить эту доску?","zh":"要删除这个看板吗？"},
 "現在のボードを削除": {"ar":"حذف اللوحة الحالية","en":"Delete current board","it":"Elimina bacheca corrente","ru":"Удалить текущую доску","zh":"删除当前看板"},
 "保存": { "en": "Save", "zh": "保存", "ar": "حفظ", "it": "Salva", "ru": "Сохранить"  },
 "名前変更": {
  "en": "Rename",
  "zh": "重命名",
  "ar": "إعادة التسمية",
  "it": "Rinomina",
  "ru": "Переименовать"
  },
 "この列とカードを削除しますか？": {"ar":"حذف هذا العمود وبطاقاته؟","en":"Delete this column and its cards?","it":"Eliminare questa colonna e le sue schede?","ru":"Удалить эту колонку и её карточки?","zh":"要删除这一列及其卡片吗？"},
 "編集": { "en": "Edit", "zh": "编辑", "ar": "تعديل", "it": "Modifica", "ru": "Изменить"  },
 "カードを追加": {
  "ar": "إضافة بطاقة",
  "en": "Add card",
  "it": "Aggiungi scheda",
  "ru": "Добавить карточку",
  "zh": "添加卡片"
  },
 "追加": {
  "en": "Add",
  "zh": "添加",
  "ar": "إضافة",
  "it": "Aggiungi",
  "ru": "Добавить",
  },
 "列を追加": {"ar":"إضافة عمود","en":"Add column","it":"Aggiungi colonna","ru":"Добавить колонку","zh":"添加列"},
 "列の名前": {"ar":"اسم العمود","en":"Column name","it":"Nome colonna","ru":"Название колонки","zh":"列名"},
 "カードを編集": {
  "ar": "تحرير البطاقات",
  "en": "Edit cards",
  "it": "Modifica schede",
  "ru": "Редактировать карточки",
  "zh": "编辑卡片"
  },
 "カードのタイトル": {"ar":"عنوان البطاقة","en":"Card title","it":"Titolo scheda","ru":"Заголовок карточки","zh":"卡片标题"},
 "詳細メモ": {"ar":"تفاصيل / ملاحظات","en":"Details / notes","it":"Dettagli / note","ru":"Подробности / заметки","zh":"详细备注"},
 "期限": {
  "en": "Expiry",
  "zh": "期限",
  "ar": "الانتهاء",
  "it": "Scadenza",
  "ru": "Срок"
  },
 "色ラベル": {"ar":"ملصق اللون","en":"Color label","it":"Etichetta colore","ru":"Цветная метка","zh":"颜色标签"},
 "キャンセル": { "en": "Cancel", "zh": "取消", "ar": "إلغاء", "it": "Annulla", "ru": "Отмена"  },
 "ボードの書き出し・取り込み": {"ar":"تصدير / استيراد اللوحة","en":"Export / import board","it":"Esporta / importa bacheca","ru":"Экспорт / импорт доски","zh":"看板导出・导入"},
 "JSONをコピー": {
  "ar": "نسخ JSON",
  "en": "Copy JSON",
  "it": "Copia JSON",
  "ru": "Копировать JSON",
  "zh": "复制 JSON"
  },
 "ボードのJSONを貼り付け": {"ar":"الصق JSON اللوحة","en":"Paste the board JSON","it":"Incolla il JSON della bacheca","ru":"Вставьте JSON доски","zh":"粘贴看板JSON"},
 "取り込む": { "en": "Import", "zh": "导入", "ar": "استيراد", "it": "Importa", "ru": "Импортировать"  },
 "まだボードがありません。ボードを作成してください。": {"ar":"لا توجد لوحات بعد. يرجى إنشاء لوحة.","en":"No boards yet. Please create a board.","it":"Nessuna bacheca. Creane una.","ru":"Досок пока нет. Создайте доску.","zh":"还没有看板。请创建看板。"},
 "週間献立プランナー": {"ar":"مخطط وجبات الأسبوع","en":"Weekly Meal Planner","it":"Pianificatore pasti settimanale","ru":"Планировщик меню на неделю","zh":"每周菜单规划器"},
 "1週間の献立を決めて買い物リストを自動作成": {"ar":"خطط وجبات أسبوع وأنشئ قائمة تسوق تلقائيًا","en":"Plan a week of meals and auto-build a shopping list","it":"Pianifica i pasti di una settimana e crea automaticamente la lista della spesa","ru":"Планируйте меню на неделю и автоматически составляйте список покупок","zh":"制定一周菜单并自动生成购物清单"},
 "月曜から日曜までの朝・昼・夜の枠に料理名と材料を入れます。和食中心・洋食中心のテンプレートから一括入力もできます。1週間分の材料は自動で集計され、買い物リストとしてチェックできます。データはこの端末に保存されます。": {"ar":"املأ أسماء الأطباق والمكونات للفطور والغداء والعشاء من الاثنين إلى الأحد. يمكنك أيضًا الملء دفعة واحدة من قوالب يابانية أو غربية. تُجمّع مكونات الأسبوع تلقائيًا في قائمة تسوق يمكنك تعليمها. تُحفظ البيانات على هذا الجهاز.","en":"Fill in dish names and ingredients for breakfast, lunch and dinner from Monday to Sunday. You can also fill everything at once from Japanese-style or Western-style templates. A week's ingredients are aggregated automatically into a shopping list you can check off. Data is stored on this device.","it":"Inserisci nomi dei piatti e ingredienti per colazione, pranzo e cena da lunedì a domenica. Puoi anche compilare tutto in una volta con i modelli in stile giapponese o occidentale. Gli ingredienti della settimana vengono aggregati automaticamente in una lista della spesa da spuntare. I dati sono salvati su questo dispositivo.","ru":"Заполняйте названия блюд и ингредиенты на завтрак, обед и ужин с понедельника по воскресенье. Можно заполнить всё сразу по японскому или западному шаблону. Ингредиенты за неделю автоматически сводятся в список покупок, который можно отмечать. Данные хранятся на этом устройстве.","zh":"在周一到周日的早・午・晚格子中填写菜名和食材。也可以用日式或西式模板一次性填写。一周的食材会自动汇总成可勾选的购物清单。数据保存在此设备上。"},
 "入力済みの枠": {"ar":"الخانات المملوءة","en":"Filled slots","it":"Caselle compilate","ru":"Заполнено ячеек","zh":"已填格子"},
 "材料の種類": {"ar":"أنواع المكونات","en":"Ingredient kinds","it":"Tipi di ingredienti","ru":"Видов ингредиентов","zh":"食材种类"},
 "買い物チェック済み": {"ar":"تم تعليمه","en":"Checked off","it":"Spuntati","ru":"Отмечено","zh":"已勾选"},
 "未チェック": {
  "en": "Unchecked",
  "zh": "未勾选",
  "ar": "غير محددة",
  "it": "Non spuntati",
  "ru": "Не отмечено"
  },
 "テンプレート": {
  "en": "Template",
  "zh": "模板",
  "ar": "القالب",
  "it": "Modello",
  "ru": "Шаблон"
  },
 "テンプレートを適用": {"ar":"تطبيق القالب","en":"Apply template","it":"Applica modello","ru":"Применить шаблон","zh":"应用模板"},
 "1週間分をすべて消しますか？": {"ar":"مسح الأسبوع بأكمله؟","en":"Clear the whole week?","it":"Cancellare tutta la settimana?","ru":"Очистить всю неделю?","zh":"要清空整周吗？"},
 "消す": {
  "ar": "مسح",
  "en": "Clear",
  "it": "Cancella",
  "ru": "Очистить",
  "zh": "清除"
  },
 "週間をクリア": {"ar":"مسح الأسبوع","en":"Clear week","it":"Svuota settimana","ru":"Очистить неделю","zh":"清空本周"},
 "曜": {"ar":"","en":"","it":"","ru":"","zh":""},
 "ごはん": {
  "en": "Feed",
  "zh": "喂食",
  "ar": "إطعام",
  "it": "Cibo",
  "ru": "Кормить"
  },
 "料理名（例：肉じゃが）": {"ar":"اسم الطبق","en":"Dish name (e.g. nikujaga)","it":"Nome del piatto","ru":"Название блюда","zh":"菜名（例：土豆炖肉）"},
 "材料（「、」区切り。買い物リストに集計されます）": {"ar":"المكونات (مفصولة بفواصل؛ تُجمّع في قائمة التسوق)","en":"Ingredients (comma-separated; aggregated into the shopping list)","it":"Ingredienti (separati da virgole; aggregati nella lista della spesa)","ru":"Ингредиенты (через запятую; попадут в список покупок)","zh":"食材（用逗号分隔；将汇总到购物清单）"},
 "この枠を空にする": {"ar":"إفراغ هذه الخانة","en":"Clear this slot","it":"Svuota questa casella","ru":"Очистить эту ячейку","zh":"清空此格"},
 "買い物リスト（自動集計）": {"ar":"قائمة التسوق (تجميع تلقائي)","en":"Shopping list (auto-aggregated)","it":"Lista della spesa (aggregata automaticamente)","ru":"Список покупок (автосводка)","zh":"购物清单（自动汇总）"},
 "リストをコピー": {
  "en": "Copy list",
  "zh": "复制列表",
  "ar": "نسخ القائمة",
  "it": "Copia elenco",
  "ru": "Копировать список"
  },
 "材料がまだ集計されていません。献立に材料を入力してください。": {"ar":"لا توجد مكونات مجمعة بعد. أدخل المكونات في خطة الوجبات.","en":"No ingredients aggregated yet. Enter ingredients in the meal plan.","it":"Nessun ingrediente aggregato. Inserisci gli ingredienti nel piano pasti.","ru":"Ингредиенты пока не сведены. Введите ингредиенты в план меню.","zh":"尚未汇总食材。请在菜单中输入食材。"},
 "週のメモ": {"ar":"مذكرة الأسبوع","en":"Week memo","it":"Memo della settimana","ru":"Заметка на неделю","zh":"本周备注"},
 "作り置きや買い物の注意など": {"ar":"ملاحظات التحضير المسبق أو التسوق، إلخ","en":"Meal-prep notes, shopping reminders, etc.","it":"Note su preparazioni anticipate o spesa, ecc.","ru":"Заметки о заготовках, покупках и т. п.","zh":"备餐或购物注意事项等"},
 "月": {"ar":"الاثنين","en":"Mon","it":"Lun","ru":"Пн","zh":"周一"},
 "火": {"ar":"الثلاثاء","en":"Tue","it":"Mar","ru":"Вт","zh":"周二"},
 "水": {"ar":"الأربعاء","en":"Wed","it":"Mer","ru":"Ср","zh":"周三"},
 "木": {"ar":"الخميس","en":"Thu","it":"Gio","ru":"Чт","zh":"周四"},
 "金": {"ar":"الجمعة","en":"Fri","it":"Ven","ru":"Пт","zh":"周五"},
 "土": {"ar":"السبت","en":"Sat","it":"Sab","ru":"Сб","zh":"周六"},
 "日": {"ar":"الأحد","en":"Sun","it":"Dom","ru":"Вс","zh":"周日"},
 "朝": {"ar":"الفطور","en":"Breakfast","it":"Colazione","ru":"Завтрак","zh":"早餐"},
 "昼": {"ar":"الغداء","en":"Lunch","it":"Pranzo","ru":"Обед","zh":"午餐"},
 "夜": {"ar":"العشاء","en":"Dinner","it":"Cena","ru":"Ужин","zh":"晚餐"},
 "和食中心": {"ar":"الطراز الياباني","en":"Japanese style","it":"Stile giapponese","ru":"Японский стиль","zh":"日式为主"},
 "洋食中心": {"ar":"الطراز الغربي","en":"Western style","it":"Stile occidentale","ru":"Западный стиль","zh":"西式为主"},
 "なし": {"ar":"لا شيء","en":"None","it":"Nessuno","ru":"Нет","zh":"无"},
 "赤": {"ar":"أحمر","en":"Red","it":"Rosso","ru":"Красный","zh":"红色"},
 "黄": {"ar":"أصفر","en":"Yellow","it":"Giallo","ru":"Жёлтый","zh":"黄色"},
 "緑": {"ar":"أخضر","en":"Green","it":"Verde","ru":"Зелёный","zh":"绿色"},
 "青": {"ar":"أزرق","en":"Blue","it":"Blu","ru":"Синий","zh":"蓝色"},
 "紫": {"ar":"بنفسجي","en":"Purple","it":"Viola","ru":"Фиолетовый","zh":"紫色"},
};

registerDict(dict);
export default dict;
