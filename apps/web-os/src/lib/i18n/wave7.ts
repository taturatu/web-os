// Wave 7 dictionary: deep links / guest mode shell strings, plus
// the Settings additions (colour scheme, settings import,
// privacy-page panels, guidance-popup switch, diagnostics).
// Registered as its own module (like wave5 / wave6) so the
// auto-generated dicts stay untouched; missing languages fall back
// to the Japanese key.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  "ゲストとして使う": {
    en: "Use as guest",
    zh: "以访客身份使用",
    ar: "الاستخدام كضيف",
    it: "Usa come ospite",
    ru: "Использовать как гость",
  },
  "ゲスト": {
    en: "Guest",
    zh: "访客",
    ar: "ضيف",
    it: "Ospite",
    ru: "Гость",
  },
  "ゲストとして利用中": {
    en: "You are browsing as a guest",
    zh: "正在以访客身份使用",
    ar: "أنت تستخدم وضع الضيف",
    it: "Stai usando la modalità ospite",
    ru: "Вы используете гостевой режим",
  },
  "ゲストモードではデータは保存されません。終了するとすべて消えます。": {
    en: "In guest mode nothing is saved. Everything is erased when you exit.",
    zh: "访客模式不会保存任何数据，退出后将全部删除。",
    ar: "في وضع الضيف لا يتم حفظ أي بيانات، ويتم مسح كل شيء عند الخروج.",
    it: "Nella modalità ospite non viene salvato nulla. All'uscita tutto viene cancellato.",
    ru: "В гостевом режиме данные не сохраняются. При выходе всё будет удалено.",
  },
  "ゲストを終了": {
    en: "Exit guest mode",
    zh: "退出访客模式",
    ar: "إنهاء وضع الضيف",
    it: "Esci dalla modalità ospite",
    ru: "Выйти из гостевого режима",
  },
  "パスワードなしで一時的に使えます。データは保存されません。": {
    en: "Use temporarily without a password. Nothing is saved.",
    zh: "无需密码即可临时使用。数据不会被保存。",
    ar: "استخدمه مؤقتًا بدون كلمة مرور. لن يتم حفظ أي بيانات.",
    it: "Usalo temporaneamente senza password. Nessun dato viene salvato.",
    ru: "Временное использование без пароля. Данные не сохраняются.",
  },
  // Wave 7 Settings additions (English; other languages fall back).
  "外観モード": { en: "Appearance mode" },
  "システム": { en: "System" },
  "ライト": { en: "Light" },
  "ダーク": { en: "Dark" },
  "「システム」はブラウザ／端末の見た目設定に従います。「ライト」「ダーク」を選ぶと、端末の設定に関係なく Web OS 全体の配色が固定されます。": {
    en: "\"System\" follows your browser / device appearance setting. Choosing \"Light\" or \"Dark\" pins the Web OS colour scheme regardless of the device setting.",
  },
  "デスクトップウィジェット（時計・天気・メモ・状態）": { en: "Desktop widgets (clock / weather / note / status)" },
  "デスクトップ上に浮かぶウィジェット表示のオン／オフです。位置とメモの内容はウィジェット側に保存されます。": {
    en: "Shows or hides the widgets floating on the desktop. Their positions and the note text are stored by the widgets themselves.",
  },
  "画面ロック": { en: "Screen lock" },
  "操作しない時間が続いたら自動でロック": { en: "Lock automatically after inactivity" },
  "自動ロックまでの時間": { en: "Time until auto-lock" },
  "ロックしない": { en: "Never" },
  "1分": { en: "1 minute" },
  "5分": { en: "5 minutes" },
  "10分": { en: "10 minutes" },
  "30分": { en: "30 minutes" },
  "ロックの解除には、アカウント設定のパスワード／パターン／生体認証を使います（未設定の場合はタップで戻れるプライバシー画面になります）。PIN の代わりとしてパターンが使えます。": {
    en: "Unlocking uses the password / pattern / biometrics from Account settings (with none set, the lock is a privacy shade you can tap through). A pattern serves as the PIN.",
  },
  "今すぐロックする": { en: "Lock now" },
  "ブラウザの履歴": { en: "Browser history" },
  "ブラウザアプリの閲覧履歴は {count} 件保存されています。": { en: "The browser app has {count} history entries saved." },
  "ブックマーク・ホームページ設定・拡大率は消えません。プライベートタブの閲覧はもともと履歴に残りません。": {
    en: "Bookmarks, the homepage setting and zoom are not erased. Private-tab browsing is never recorded in history.",
  },
  "履歴をすべて消去しますか？元に戻せません。": { en: "Erase all history? This cannot be undone." },
  "すべて消去": { en: "Erase all" },
  "閲覧履歴をすべて消去": { en: "Erase all browsing history" },
  "閲覧履歴を消去しました": { en: "Browsing history erased" },
  "システム診断": { en: "System diagnostics" },
  "高速な共有メモリ（Linux / エミュレータ系で使用）": { en: "Fast shared memory (used by the Linux / emulator features)" },
  "クロスオリジン分離（crossOriginIsolated）": { en: "Cross-origin isolation (crossOriginIsolated)" },
  "SharedArrayBuffer の前提条件": { en: "Required for SharedArrayBuffer" },
  "アプリ用の高速な端末内ファイル保存": { en: "Fast on-device file storage for apps" },
  "GPU を使う描画・AI 処理": { en: "GPU-accelerated rendering and AI work" },
  "Push 通知": { en: "Push notifications" },
  "Web OS からのお知らせ通知の前提条件": { en: "Required for Web OS announcement notifications" },
  "オフライン保存・自動更新の前提条件": { en: "Required for offline storage and auto-updates" },
  "生体認証（WebAuthn）": { en: "Biometrics (WebAuthn)" },
  "ロック解除の生体認証の前提条件": { en: "Required for biometric unlock" },
  "通知の許可状態": { en: "Notification permission" },
  "このブラウザは通知に対応していません": { en: "This browser does not support notifications" },
  "許可されています": { en: "Granted" },
  "ブロックされています（ブラウザのサイト設定で変更できます）": { en: "Blocked (change it in the browser's site settings)" },
  "まだ許可されていません": { en: "Not granted yet" },
  "対応": { en: "Supported" },
  "非対応": { en: "Not supported" },
  "この端末・ブラウザで今測った結果です。対応状況はブラウザの種類や設定で変わります。": {
    en: "Measured live on this device and browser. Support depends on the browser and its settings.",
  },
  "案内ポップアップを表示しない": { en: "Don't show guidance popups" },
  "オンにすると、通知の案内・フィードバックのお願い・アプリ評価のお願いなど、案内系のポップアップカードが出なくなります。空き容量の警告など大切な警告は対象外です。": {
    en: "When on, guidance popup cards — notification prompts, feedback requests, app-rating requests — never appear. Important warnings such as low storage are not affected.",
  },
  "設定を読み込む（インポート）": { en: "Import settings" },
  "上の「JSONで保存」で書き出した設定ファイルを読み込みます。知らない項目や形式の違う値は自動で無視されます。": {
    en: "Load a settings file exported with \"Save as JSON\" above. Unknown keys and values in the wrong format are ignored automatically.",
  },
  "設定ファイルを選ぶ": { en: "Choose a settings file" },
  "読み込めませんでした（JSONとして読めません）": { en: "Could not import (not valid JSON)" },
  "読み込めませんでした（使える設定項目がありません）": { en: "Could not import (no usable settings found)" },
  "設定を読み込みました": { en: "Settings imported" },
  "再読み込みして完全に反映する": { en: "Reload to apply fully" },
  "起動時は、実際の初期化ステップを表示する起動画面が出ます。固定の再生時間はなく、ステップがすべて終わり次第デスクトップへ移ります（途中で固まった場合は安全のため自動で進みます）。": {
    en: "At startup a boot screen shows the actual initialization steps. There is no fixed duration: it hands off to the desktop as soon as every step finishes (and advances automatically as a safety measure if a step ever wedges).",
  },
};

registerDict(dict);
