// Quick dock + friend-share + ad-gate perk wording (2026-12-30).
// Registered as its own module so the auto-generated dicts stay untouched.
// Wording rule (owner decision 2026-12-30): the ad gate alone gives
// supporter points / the every-3rd-pass upper reward / limited wallpapers
// — Pro is only activated by the ad gate PLUS the Scratch task. Nothing
// here promises Pro from a single ad.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  // --- friend share ---
  "友だちに送る": {
    en: "Send to a friend",
    zh: "发送给朋友",
    ar: "أرسل إلى صديق",
    it: "Invia a un amico",
    ru: "Отправить другу",
  },
  "このリンクを送るだけ。相手もインストールなしで、すぐに Web OS を使えます。": {
    en: "Just send this link. Your friend can use Web OS right away — nothing to install.",
    zh: "只需发送这个链接。对方无需安装，马上就能使用 Web OS。",
    ar: "أرسل هذا الرابط فقط، وسيتمكن صديقك من استخدام Web OS فورًا دون أي تثبيت.",
    it: "Basta inviare questo link: il tuo amico usa Web OS subito, senza installare nulla.",
    ru: "Просто отправьте эту ссылку — друг сразу сможет пользоваться Web OS без установки.",
  },
  "ブラウザで動くデスクトップ「Web OS」。アプリもゲームもブラウザも入ってて、インストールなしで開けるよ。": {
    en: "Web OS — a desktop that runs in your browser. Apps, games and a browser are all built in, and it opens with nothing to install.",
    zh: "在浏览器里运行的桌面「Web OS」。应用、游戏、浏览器全都有，无需安装就能打开。",
    ar: "Web OS — سطح مكتب يعمل في المتصفح. التطبيقات والألعاب والمتصفح كلها بداخله ويُفتح دون تثبيت.",
    it: "Web OS — un desktop che gira nel browser. App, giochi e browser sono già inclusi e si apre senza installare nulla.",
    ru: "Web OS — рабочий стол прямо в браузере. Приложения, игры и браузер уже внутри, открывается без установки.",
  },
  "招待リンクで限定壁紙も解放されます（相手にも特典）。": {
    en: "The invite link also unlocks limited wallpapers (a perk for your friend too).",
    zh: "使用邀请链接还能解锁限定壁纸（对方也有福利）。",
    ar: "رابط الدعوة يفتح أيضًا خلفيات محدودة (مكافأة لصديقك أيضا).",
    it: "Con il link d'invito si sbloccano anche gli sfondi limitati (un premio anche per l'amico).",
    ru: "Пригласительная ссылка также открывает лимитированные обои (бонус и другу).",
  },
  "リンクをコピー": {
    en: "Copy link",
    zh: "复制链接",
    ar: "انسخ الرابط",
    it: "Copia link",
    ru: "Скопировать ссылку",
  },
  "LINEで送る": {
    en: "Send on LINE",
    zh: "用 LINE 发送",
    ar: "أرسل عبر LINE",
    it: "Invia su LINE",
    ru: "Отправить в LINE",
  },
  "Xでポスト": {
    en: "Post on X",
    zh: "在 X 上发帖",
    ar: "انشر على X",
    it: "Pubblica su X",
    ru: "Опубликовать в X",
  },
  "その他で共有": {
    en: "Share via…",
    zh: "用其他方式分享",
    ar: "شارك عبر…",
    it: "Condividi tramite…",
    ru: "Поделиться через…",
  },
  "送る相手を選んでね": {
    en: "Pick who to send it to",
    zh: "选择发送对象",
    ar: "اختر من ترسل إليه",
    it: "Scegli a chi inviarlo",
    ru: "Выберите, кому отправить",
  },

  // --- quick dock: ad perks chip + progress ---
  "広告で特典": {
    en: "Perks from ads",
    zh: "看广告领福利",
    ar: "مكافآت من الإعلانات",
    it: "Premi dagli annunci",
    ru: "Бонусы за рекламу",
  },
  "あと{n}回で上位賞確定": {
    en: "{n} more to a guaranteed top reward",
    zh: "再 {n} 次必得高级奖励",
    ar: "باقي {n} للفوز المضمون بجائزة عليا",
    it: "Ancora {n} per un premio alto garantito",
    ru: "Ещё {n} — и гарантированный топ-приз",
  },
  "ポイント残高: {pt}pt": {
    en: "Points: {pt} pt",
    zh: "积分余额：{pt}pt",
    ar: "رصيد النقاط: {pt} نقطة",
    it: "Saldo punti: {pt} pt",
    ru: "Баланс баллов: {pt} б.",
  },
  "広告ゲート通過 {n} 回 ・ あと{r}回で上位賞確定（進行 {p}/3）": {
    en: "{n} ad-gate passes · {r} more to a guaranteed top reward (progress {p}/3)",
    zh: "已通过广告关卡 {n} 次 ・ 再 {r} 次必得高级奖励（进度 {p}/3）",
    ar: "اجتياز بوابة الإعلانات {n} مرة · باقي {r} لجائزة عليا مضمونة (التقدم {p}/3)",
    it: "{n} pass del gate pubblicitario · ancora {r} per un premio alto garantito (progresso {p}/3)",
    ru: "Проходов рекламного шлюза: {n} · ещё {r} до гарантированного топ-приза (прогресс {p}/3)",
  },

  // --- locked item teaser ---
  "広告で無料解放": {
    en: "Unlock free with ads",
    zh: "看广告免费解锁",
    ar: "افتحه مجانًا بالإعلانات",
    it: "Sblocca gratis con gli annunci",
    ru: "Открыть бесплатно за рекламу",
  },
  "広告ゲートを開いて解放する": {
    en: "Open the ad gate to unlock",
    zh: "打开广告关卡来解锁",
    ar: "افتح بوابة الإعلانات للفتح",
    it: "Apri il gate pubblicitario per sbloccare",
    ru: "Откройте рекламный шлюз, чтобы открыть",
  },
  "ロック中。タップで解放のしかたを見る": {
    en: "Locked — tap to see how to unlock",
    zh: "已锁定。点击查看解锁方法",
    ar: "مقفل — اضغط لمعرفة طريقة الفتح",
    it: "Bloccato — tocca per vedere come sbloccarlo",
    ru: "Заблокировано — нажмите, чтобы узнать, как открыть",
  },

  // --- reassurance line under the ad buttons ---
  "無料・登録なし・すぐ戻る": {
    en: "Free · no sign-up · back in a moment",
    zh: "免费・无需注册・马上回来",
    ar: "مجاني · بدون تسجيل · والعودة سريعة",
    it: "Gratis · senza registrazione · torni subito",
    ru: "Бесплатно · без регистрации · быстро вернуться",
  },
  "広告はリンク先で数秒待つだけ。アカウント登録も個人情報の入力もいりません。": {
    en: "The ad is just a few seconds on the linked page. No account, no personal details.",
    zh: "广告只需在链接页面等几秒。无需注册账号，也不用填写个人信息。",
    ar: "الإعلان مجرد ثوانٍ على الصفحة المفتوحة. لا حساب ولا بيانات شخصية.",
    it: "L'annuncio è solo qualche secondo sulla pagina aperta. Nessun account, nessun dato personale.",
    ru: "Реклама — это пара секунд на открытой странице. Без аккаунта и личных данных.",
  },

  // --- ad-gate wording: perks first, Pro needs the Scratch task too ---
  "広告でおトクに解放": {
    en: "Unlock perks with ads",
    zh: "看广告，解锁福利",
    ar: "افتح المكافآت بالإعلانات",
    it: "Sblocca i premi con gli annunci",
    ru: "Открывайте бонусы за рекламу",
  },
  "広告ゲートを通過すると、サポーターポイントとおみくじの抽選チャンスがもらえます（3回に1回は上位賞以上が確定）。限定壁紙や隠しアプリ「サポーターの小部屋」が当たることもあります。Pro の有効化には、広告ゲートに加えて Scratch タスクの達成が必要です。": {
    en: "Passing the ad gate gives you supporter points and an omikuji draw chance (every 3rd pass guarantees an upper-tier reward or better). You may also win limited wallpapers or the hidden app “Supporter's Room”. Activating Pro requires the Scratch task as well as the ad gate.",
    zh: "通过广告关卡可获得支持者积分和抽签机会（每 3 次必得上位奖励以上）。还有机会抽中限定壁纸或隐藏应用「支持者的小房间」。激活 Pro 除了通过广告关卡外，还需要完成 Scratch 任务。",
    ar: "اجتياز بوابة الإعلانات يمنحك نقاط دعم وفرصة سحب أوميكوجي (كل 3 مرات يضمن جائزة من الفئة العليا أو أفضل). وقد تفوز بخلفيات محدودة أو التطبيق المخفي «غرفة الداعم». تفعيل Pro يتطلب مهمة Scratch إلى جانب بوابة الإعلانات.",
    it: "Superare il gate pubblicitario dà punti sostenitore e un'estrazione omikuji (ogni 3 passaggi garantisce un premio di fascia alta o superiore). Puoi vincere anche sfondi limitati o l'app nascosta «Stanza del sostenitore». Per attivare Pro serve anche l'attività Scratch, oltre al gate pubblicitario.",
    ru: "Прохождение рекламного шлюза даёт баллы поддержки и шанс на розыгрыш омикудзи (каждый 3-й проход гарантирует приз верхней категории или выше). Также можно выиграть лимитированные обои или скрытое приложение «Комната сторонника». Для активации Pro, помимо рекламного шлюза, нужно выполнить задание Scratch.",
  },
  "広告ゲートを通過したお礼に、サポーターポイントとおみくじの抽選チャンスがもらえます（3回に1回は上位賞以上が確定）。限定壁紙や隠しアプリ「サポーターの小部屋」が当たることもあります。Pro の有効化には、広告ゲートに加えて Scratch タスクの達成も必要です。": {
    en: "As a thank-you for passing the ad gate you get supporter points and an omikuji draw chance (every 3rd pass guarantees an upper-tier reward or better). You may also win limited wallpapers or the hidden app “Supporter's Room”. Activating Pro also needs the Scratch task, not just the ad gate.",
    zh: "作为通过广告关卡的谢礼，可获得支持者积分和抽签机会（每 3 次必得上位奖励以上）。还有机会抽中限定壁纸或隐藏应用「支持者的小房间」。激活 Pro 还需要完成 Scratch 任务，不能只靠广告关卡。",
    ar: "كشكر على اجتياز بوابة الإعلانات تحصل على نقاط دعم وفرصة سحب أوميكوجي (كل 3 مرات يضمن جائزة عليا أو أفضل). وقد تفوز بخلفيات محدودة أو التطبيق المخفي «غرفة الداعم». تفعيل Pro يحتاج أيضًا مهمة Scratch وليس بوابة الإعلانات وحدها.",
    it: "Come ringraziamento per il gate pubblicitario ricevi punti sostenitore e un'estrazione omikuji (ogni 3 passaggi garantisce un premio alto o superiore). Puoi vincere anche sfondi limitati o l'app nascosta «Stanza del sostenitore». Per attivare Pro serve anche l'attività Scratch, non basta il gate pubblicitario.",
    ru: "В благодарность за прохождение рекламного шлюза вы получаете баллы поддержки и шанс на розыгрыш омикудзи (каждый 3-й проход гарантирует приз верхней категории или выше). Также можно выиграть лимитированные обои или скрытое приложение «Комната сторонника». Для активации Pro одной рекламы мало — нужно ещё задание Scratch.",
  },
  "広告ゲートで解放する": {
    en: "Unlock at the ad gate",
    zh: "通过广告关卡解锁",
    ar: "افتح عبر بوابة الإعلانات",
    it: "Sblocca con il gate pubblicitario",
    ru: "Открыть через рекламный шлюз",
  },
  "広告でポイント・抽選チャンス（3回ごとに上位賞確定）": {
    en: "Ads → points & draw chances (every 3rd pass guarantees a top reward)",
    zh: "看广告得积分和抽签机会（每 3 次必得上位奖励）",
    ar: "إعلانات ← نقاط وفرص سحب (كل 3 مرات جائزة عليا مؤكدة)",
    it: "Annunci → punti e possibilità di estrazione (ogni 3 passaggi premio alto garantito)",
    ru: "Реклама → баллы и шансы на розыгрыш (каждый 3-й проход — гарантированный топ-приз)",
  },

  // --- RxPanel / AdGateIntroModal: ad-gate pass is NOT Pro (owner decision 2026-12-30) ---
  "Pro になると、YouTube・TikTok の1日の視聴上限がなくなり、Muse などの Pro 限定機能が使えます。アカウント登録は不要で、下の「広告ゲートの通過」と「Scratch タスク」の両方を満たすとこの端末で Pro が有効になります。広告ゲートだけでは Pro になりません。": {
    en: "With Pro, the daily YouTube / TikTok watch limits disappear and Pro-only features such as Muse become available. No account is needed: satisfy BOTH the ad-gate pass and the Scratch task below and Pro is activated on this device. Passing the ad gate alone does not give Pro.",
    zh: "升级到 Pro 后，YouTube 和 TikTok 的每日观看上限将取消，还可以使用 Muse 等 Pro 专属功能。无需注册账号：同时满足下面的「通过广告关卡」和「Scratch 任务」后，即可在此设备上激活 Pro。仅通过广告关卡不会成为 Pro。",
    ar: "مع Pro تختفي حدود المشاهدة اليومية على YouTube وTikTok وتصبح الميزات الخاصة مثل Muse متاحة. لا حاجة إلى حساب: عند استيفاء «اجتياز بوابة الإعلانات» و«مهمة Scratch» أدناه معًا، يتم تفعيل Pro على هذا الجهاز. اجتياز بوابة الإعلانات وحده لا يمنح Pro.",
    it: "Con Pro spariscono i limiti giornalieri di YouTube / TikTok e diventano disponibili le funzioni riservate come Muse. Non serve un account: soddisfa SIA il passaggio del gate pubblicitario SIA l'attività Scratch qui sotto e Pro si attiva su questo dispositivo. Superare solo il gate pubblicitario non attiva Pro.",
    ru: "С Pro исчезают дневные лимиты YouTube / TikTok и становятся доступны функции только для Pro, например Muse. Аккаунт не нужен: выполните И прохождение рекламного шлюза, И задание Scratch ниже — и Pro активируется на этом устройстве. Одно только прохождение рекламного шлюза не даёт Pro.",
  },
  "広告ゲートは通過済みです（Pro はまだ有効ではありません）": {
    en: "Ad gate passed (Pro is not active yet)",
    zh: "已通过广告关卡（Pro 尚未生效）",
    ar: "تم اجتياز بوابة الإعلانات (لم يتم تفعيل Pro بعد)",
    it: "Gate pubblicitario superato (Pro non è ancora attivo)",
    ru: "Рекламный шлюз пройден (Pro пока не активирован)",
  },
  "広告ゲートの通過は確認できましたが、広告ゲートだけでは Pro になりません。続けて Scratch タスクを達成して「Pro を有効化」を押すと、この端末で Pro が有効になります。": {
    en: "Your ad-gate pass is confirmed, but the ad gate alone does not give Pro. Next, complete the Scratch task and press \"Activate Pro\" to activate Pro on this device.",
    zh: "已确认通过广告关卡，但仅通过广告关卡不会成为 Pro。接下来完成 Scratch 任务并点击「激活 Pro」，即可在此设备上激活 Pro。",
    ar: "تم تأكيد اجتياز بوابة الإعلانات، لكن اجتيازها وحده لا يمنح Pro. بعد ذلك أكمل مهمة Scratch واضغط «تفعيل Pro» لتفعيل Pro على هذا الجهاز.",
    it: "Il passaggio del gate pubblicitario è confermato, ma il solo gate pubblicitario non dà Pro. Ora completa l'attività Scratch e premi «Attiva Pro» per attivare Pro su questo dispositivo.",
    ru: "Прохождение рекламного шлюза подтверждено, но сам по себе рекламный шлюз не даёт Pro. Теперь выполните задание Scratch и нажмите «Активировать Pro», чтобы активировать Pro на этом устройстве.",
  },
  "広告ゲート通過の有効期限": {
    en: "Ad-gate pass valid until",
    zh: "广告关卡通过有效期至",
    ar: "تصريح اجتياز بوابة الإعلانات صالح حتى",
    it: "Passaggio del gate pubblicitario valido fino al",
    ru: "Прохождение рекламного шлюза действительно до",
  },
  "① 広告ゲートを通過する": {
    en: "① Pass the ad gate",
    zh: "① 通过广告关卡",
    ar: "① اجتز بوابة الإعلانات",
    it: "① Supera il gate pubblicitario",
    ru: "① Пройдите рекламный шлюз",
  },
  "広告ゲートを通過すると、サポーターポイントとおみくじの抽選チャンスがもらえます（3回に1回は上位賞以上が確定）。限定壁紙や隠しアプリ「サポーターの小部屋」が当たることもあります。広告ゲートだけでは Pro になりません。": {
    en: "Passing the ad gate gives you supporter points and an omikuji draw chance (every 3rd pass guarantees an upper-tier reward or better). You may also win limited wallpapers or the hidden app “Supporter's Room”. The ad gate alone does not give Pro.",
    zh: "通过广告关卡可获得支持者积分和抽签机会（每 3 次必得上位奖励以上）。还有机会抽中限定壁纸或隐藏应用「支持者的小房间」。仅通过广告关卡不会成为 Pro。",
    ar: "اجتياز بوابة الإعلانات يمنحك نقاط دعم وفرصة سحب أوميكوجي (كل 3 مرات يضمن جائزة من الفئة العليا أو أفضل). وقد تفوز بخلفيات محدودة أو التطبيق المخفي «غرفة الداعم». اجتياز البوابة وحده لا يمنح Pro.",
    it: "Superare il gate pubblicitario dà punti sostenitore e un'estrazione omikuji (ogni 3 passaggi garantisce un premio di fascia alta o superiore). Puoi vincere anche sfondi limitati o l'app nascosta «Stanza del sostenitore». Il solo gate pubblicitario non dà Pro.",
    ru: "Прохождение рекламного шлюза даёт баллы поддержки и шанс на розыгрыш омикудзи (каждый 3-й проход гарантирует приз верхней категории или выше). Также можно выиграть лимитированные обои или скрытое приложение «Комната сторонника». Сам по себе рекламный шлюз не даёт Pro.",
  },
  "広告ゲートは通過済みです。Pro にするには Scratch タスクも達成してください。": {
    en: "Ad gate passed. Complete the Scratch task as well to get Pro.",
    zh: "已通过广告关卡。要成为 Pro，还需要完成 Scratch 任务。",
    ar: "تم اجتياز بوابة الإعلانات. أكمل مهمة Scratch أيضًا للحصول على Pro.",
    it: "Gate pubblicitario superato. Completa anche l'attività Scratch per ottenere Pro.",
    ru: "Рекламный шлюз пройден. Чтобы получить Pro, выполните также задание Scratch.",
  },
  "広告で特典を受け取る": {
    en: "Get perks from ads",
    zh: "看广告领福利",
    ar: "احصل على مكافآت من الإعلانات",
    it: "Ricevi premi dagli annunci",
    ru: "Получите бонусы за рекламу",
  },
  "広告のページで簡単な手順を進めるだけ（無料・登録なし・すぐ戻る）。通過するとサポーターポイントや抽選チャンスがもらえ、広告ゲートの通過が記録されます。Pro の有効化には、これに加えて Scratch タスクの達成が必要です。初めての方には、次に手順をご案内します。": {
    en: "Just follow a few simple steps on the ad page (free · no sign-up · back in a moment). Passing gives supporter points and a draw chance and records your ad-gate pass. Activating Pro also needs the Scratch task. First-time visitors get a short walkthrough next.",
    zh: "只需在广告页面完成几个简单步骤（免费・无需注册・马上回来）。通过后可获得支持者积分和抽签机会，并记录广告关卡通过。激活 Pro 还需要完成 Scratch 任务。首次使用会在下一步引导操作步骤。",
    ar: "اتبع خطوات بسيطة في صفحة الإعلان فقط (مجاني · بدون تسجيل · والعودة سريعة). الاجتياز يمنحك نقاط دعم وفرصة سحب ويسجل اجتياز بوابة الإعلانات. تفعيل Pro يحتاج أيضًا مهمة Scratch. للزوار الجدد نعرض الخطوات التالية.",
    it: "Segui pochi semplici passaggi sulla pagina dell'annuncio (gratis · senza registrazione · torni subito). Superandolo ricevi punti sostenitore e una possibilità di estrazione e viene registrato il passaggio del gate. Per attivare Pro serve anche l'attività Scratch. Ai nuovi utenti mostriamo subito i passaggi.",
    ru: "Просто выполните несколько простых шагов на странице рекламы (бесплатно · без регистрации · быстро вернуться). За прохождение дают баллы поддержки и шанс на розыгрыш, а проход рекламного шлюза записывается. Для активации Pro нужно ещё задание Scratch. Новичкам далее покажем шаги.",
  },
};

registerDict(dict);
