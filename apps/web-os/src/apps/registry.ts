import { appVersion } from "./appVersions";
import { IS_CF_FLAVOR, IS_LITE_FLAVOR } from "../lib/flavor";
import { REGISTRY_DICT } from "../lib/i18n/registry";
import { normalizedIncludes } from "../lib/searchNormalize";
import type { Lang } from "../lib/i18n";

// Current UI language, read from the device-level mirror that lib/i18n
// keeps in sync (webos.sys.lang.v1). registry.ts is imported by
// vite.config.ts in Node, so it must not import lib/i18n at runtime
// (that chain reaches Storage/localStorage at module top level).
function currentLang(): Lang {
  try {
    if (typeof localStorage === "undefined") return "ja";
    const v = localStorage.getItem("webos.sys.lang.v1");
    return v === "en" || v === "zh" || v === "ar" || v === "it" || v === "ru" ? v : "ja";
  } catch {
    return "ja";
  }
}

/** Shell theme id from the device-level mirror lib/settings keeps
 *  (webos.sys.theme.v1). Guarded exactly like currentLang above:
 *  registry.ts is also imported in Node (vite.config.ts). */
function currentShellThemeId(): string {
  try {
    if (typeof localStorage === "undefined") return "win10";
    return localStorage.getItem("webos.sys.theme.v1") ?? "win10";
  } catch {
    return "win10";
  }
}

/**
 * The browser app wears each OS's own default-browser brand
 * (2026-12-08, owner instruction: "なんで Chrome じゃなくて Web OS
 * なんだよ。Chrome って書いてよ"). ChromeOS / Android → Chrome,
 * the Apple themes → Safari, Windows → Microsoft Edge, Ubuntu →
 * Firefox. Proper nouns — shown as-is in every language.
 */
export function browserBrandName(): string {
  switch (currentShellThemeId()) {
    case "chromeos":
    case "android":
    case "androidtab":
      return "Chrome";
    case "ios":
    case "iphone":
    case "macos":
      return "Safari";
    case "ubuntu":
      return "Firefox";
    default:
      return "Microsoft Edge";
  }
}

/** The store app likewise wears each OS's own store brand
 *  (2026-12-08): Google Play on ChromeOS / Android (its Play-style
 *  dress already exists for CB mode and now covers Android too),
 *  Microsoft Store on Windows, App Center on Ubuntu, App Store on
 *  the Apple themes. */
export function storeBrandName(): string {
  switch (currentShellThemeId()) {
    case "chromeos":
    case "android":
    case "androidtab":
      return "Google Play";
    case "win10":
    case "win11":
      return "Microsoft Store";
    case "ubuntu":
      return "App Center";
    default:
      return "App Store";
  }
}

export interface AppDef {
  id: string;
  title: string;
  icon: string;
  description: string;
  /** App-store version (see appVersions.ts). Updates are offered in
   *  the store when this exceeds the version recorded at install. */
  version: string;
}

const APPS_RAW: Omit<AppDef, "version">[] = [
  {
    id: "browser",
    title: "Web Browser",
    icon: "globe",
    description: "Browse any site through the Ultraviolet + Wisp proxy",
  },
  {
    id: "appstore",
    title: "App Store",
    icon: "shopping-bag",
    description: "アプリのインストール / アンインストール",
  },
  {
    id: "whatsnew",
    title: "新機能紹介",
    icon: "sparkles",
    description: "アップデートで追加された新機能の紹介（更新後に自動で開きます）",
  },
  {
    id: "linux",
    title: "Linux",
    icon: "square-terminal",
    description: "本物の Linux カーネル（unkernel）で動く Debian 13 / Alpine。apt・apk が使える実環境",
  },
  {
    id: "android",
    title: "Android",
    icon: "smartphone",
    description: "ブラウザの中で動く本物の Android 17（LineageOS）。arm64 の APK をドラッグ＆ドロップで実行（外部サービス wasmdroid）",
  },
  { id: "terminal", title: "ターミナル", icon: "square-terminal", description: "疑似シェル（help / ls / open など）" },
  { id: "notepad", title: "メモ帳", icon: "notebook-pen", description: "複数メモをブラウザ内に自動保存" },
  { id: "codeeditor", title: "コードエディタ", icon: "code", description: "タブ編集・JS実行つき、localStorage保存" },
  { id: "devstudio", title: "開発スタジオ", icon: "hammer", description: "HTML/CSS/JSでアプリを作って、Web OSのアプリとして登録できる開発環境" },
  { id: "musicstudio", title: "音楽スタジオ", icon: "audio-lines", description: "ピアノロールとステップシーケンサで作曲、WAV/MIDI書き出し対応" },
  { id: "files", title: "ファイル", icon: "folder-open", description: "Chromeの実フォルダを読み書き（File System Access）" },
  { id: "settings", title: "設定", icon: "settings", description: "壁紙・テーマ色・時計形式" },
  // Chromebookモード（2026-12-02）: CBプロファイルの初期アプリとして
  // 入る2本。通常モードの初期アプリには入れない（カタログには載る）。
  { id: "keyboardshortcuts", title: "キーボードショートカット", icon: "keyboard", description: "ChromeOSの主なキーボードショートカット一覧" },
  { id: "explore", title: "使い方・ヒント", icon: "compass", description: "ChromeOSの使い方ヒントをカードで紹介" },
  { id: "calculator", title: "電卓", icon: "calculator", description: "四則演算とパーセント" },
  { id: "clock", title: "時計・タイマー", icon: "alarm-clock", description: "時計 / ストップウォッチ / タイマー / アラーム" },
  { id: "calendar", title: "カレンダー", icon: "calendar", description: "月表示と日ごとの予定メモ" },
  { id: "weather", title: "天気", icon: "cloud-sun", description: "Open-Meteoで久留米の天気を表示" },
  { id: "taskmanager", title: "タスクマネージャ", icon: "activity", description: "ウィンドウ一覧と実測パフォーマンス（FPS・JSヒープ・稼働時間）" },
  { id: "routines", title: "ルーチン", icon: "repeat", description: "決まった時刻や手動で、アプリ起動・モード・デスク切替などを順番にまとめて実行" },
  { id: "music", title: "音楽", icon: "music", description: "Audiusの実音源を検索・ストリーミング再生する実アプリ（簡易シンセも内蔵）" },
  { id: "photos", title: "フォト", icon: "image", description: "picsum.photos の実写真を閲覧する実アプリ（撮影者クレジット付き）" },
  { id: "paint", title: "ペイント", icon: "palette", description: "Canvasお絵描き、PNG保存" },
  { id: "camera", title: "カメラ", icon: "camera", description: "getUserMediaプレビューと撮影" },
  { id: "minesweeper", title: "マインスイーパ", icon: "bomb", description: "10×10・地雷15個" },
  { id: "snake", title: "スネーク", icon: "worm", description: "矢印キーで操作" },
  { id: "game2048", title: "2048", icon: "layout-grid", description: "タイルを合体させて2048を目指す" },
  { id: "memory", title: "神経衰弱", icon: "brain", description: "絵文字ペア合わせ" },
  { id: "breakout", title: "ブロック崩し", icon: "brick-wall", description: "パドルでボールを跳ね返す" },
  { id: "othello", title: "オセロ", icon: "contrast", description: "簡易AI（白）と対戦" },
  { id: "todo", title: "タスクリスト", icon: "list-checks", description: "チェック式ToDo、自動保存" },
  { id: "pomodoro", title: "ポモドーロ", icon: "timer", description: "25分集中＋休憩のサイクルタイマー" },
  { id: "unitconverter", title: "単位変換", icon: "ruler", description: "長さ・重さ・温度・速さ・データ量" },
  { id: "qrcode", title: "QRコード生成", icon: "qr-code", description: "テキスト/URLからQRを作成、PNG保存" },
  { id: "dice", title: "サイコロ＆ルーレット", icon: "dices", description: "サイコロと抽選ルーレット" },
  { id: "markdown", title: "マークダウン", icon: "square-pen", description: "書くと同時にプレビュー、自動保存" },
  { id: "jsonformatter", title: "JSON整形", icon: "braces", description: "整形・圧縮・検証、エラー位置表示" },
  { id: "devconsole", title: "コンソール", icon: "terminal", description: "Chrome風の開発者コンソール（JS実行・ログ表示）" },
  { id: "passwordgen", title: "パスワード生成", icon: "key-round", description: "安全な乱数で強力パスワードを作成" },
  { id: "bmi", title: "BMI計算", icon: "weight", description: "BMI判定と記録グラフ代わりの履歴" },
  { id: "colortools", title: "カラーツール", icon: "swatch-book", description: "HEX/RGB/HSL変換・パレット・コントラスト比" },
  { id: "texttools", title: "テキストツール", icon: "type", description: "文字数・行ソート・重複削除・Base64変換" },
  {
    id: "feedback",
    title: "フィードバック",
    icon: "messages-square",
    description: "Web OSの改善点を送る（開発側が定期的に確認して直します）",
  },
  {
    id: "aiconcierge",
    title: "AIコンシェルジュ",
    icon: "sparkles",
    description: "自然言語で頼むとアプリ起動・テーマ変更・壁紙変更・ロックなどをOSが実際に実行する（オフライン対応）",
  },
  {
    id: "snip",
    title: "スクショ",
    icon: "scissors",
    description: "画面を取り込んで範囲を切り抜き、ペン・矢印・モザイクで注釈して保存する",
  },
  {
    id: "achievements",
    title: "実績",
    icon: "trophy",
    description: "Web OSを使い込むと解除される隠し実績（トロフィー）コレクション",
  },
  {
    id: "support",
    title: "応援・寄付",
    icon: "heart",
    description: "寄付や広告視聴で開発を支えるページ（紹介コード・投げ銭・差し入れ窓口）",
  },
  // ---- Wave 10（2026-12-14）新規アプリ ----
  { id: "hubcalc", title: "計算の棚", icon: "calculator", description: "計算まわりのアプリを集めた入口" },
  // ---- Wave 11（2026-12-15）棚の横展開 ----
  { id: "hubgame", title: "ゲームの棚", icon: "gamepad-2", description: "ゲームを集めた入口" },
  { id: "hublife", title: "くらしの棚", icon: "house", description: "くらしに役立つアプリを集めた入口" },
  { id: "hubtext", title: "テキストの棚", icon: "notebook-pen", description: "文章まわりのアプリを集めた入口" },
  { id: "hubdev", title: "開発の棚", icon: "hammer", description: "開発まわりのアプリを集めた入口" },
  { id: "hublearn", title: "まなびの棚", icon: "book-open", description: "学びまわりのアプリを集めた入口" },
  { id: "keywallet", title: "セキュリティキー手帳", icon: "lock-keyhole", description: "2段階認証の確認コード（暗号化ボールト内）" },
  { id: "hintseed", title: "使い方の種", icon: "sprout", description: "OSの小技カード集" },
  { id: "docs3", title: "書類づくり", icon: "file-text", description: "見積書・請求書・納品書を作成" },
  { id: "quizlab", title: "クイズ工房", icon: "brain", description: "自作クイズと数列ジェネレータ" },
  { id: "majority", title: "かんたん多数決", icon: "users", description: "端末内完結の投票" },
  { id: "topicwatch", title: "議題ストップウォッチ", icon: "timer", description: "会議の議題ごとの持ち時間を計測" },
  { id: "deskbreak", title: "デスク小休止", icon: "coffee", description: "作業と目の休憩のリズム作り" },
                { id: "sellassist", title: "出品アシスタント", icon: "package", description: "宅配サイズ・送料目安・手取りの計算" },
  { id: "namebuilder", title: "ファイル名ビルダー", icon: "letter-text", description: "連番つきファイル名リストを作成" },
                // ---- Wave 4（2026-12-13）新規アプリ ----
  { id: "mediaconvert", title: "メディア変換スタジオ", icon: "refresh-cw", description: "画像・音声・動画をブラウザ標準機能だけで変換・切り出し" },
  { id: "pdfworkbench", title: "PDFワークベンチ", icon: "file-text", description: "PDFの結合・分割・ページ編集と画像への変換" },
  { id: "offlineai", title: "オフラインAI", icon: "bot", description: "WebGPUで端末内だけで動くAIチャット（モデルは初回だけ取得）" },
  { id: "emulator", title: "レトロゲーム", icon: "gamepad-2", description: "自分のNES ROMを読み込んで遊べるエミュレーター" },
  { id: "airdrop", title: "AirDrop", icon: "radio", description: "WebRTCで端末同士が直接ファイルとテキストを送り合う" },
  { id: "remote", title: "リモート接続", icon: "monitor", description: "VNCリモートデスクトップとWebSSHゲートウェイ接続" },
  { id: "rss", title: "RSSリーダー", icon: "radio", description: "フィード登録・既読管理・OPML対応のリーダー" },
  { id: "whiteboard", title: "ホワイトボード", icon: "paintbrush", description: "無限キャンバスに自由に描けるホワイトボード" },
  { id: "slides", title: "スライド", icon: "chart-bar", description: "Markdownからプレゼン資料を作って発表する" },
  { id: "party", title: "パーティゲーム", icon: "party-popper", description: "五目・ワードウルフ・お絵描き伝言・早押しクイズ" },
  // ---- Wave 5（2026-12-13）新規アプリ ----
  { id: "videoeditor", title: "動画編集", icon: "clapperboard", description: "トリム・結合・テロップ・倍速のショート動画タイムライン編集" },
  { id: "voicechanger", title: "ボイスチェンジャー＆効果音", icon: "mic", description: "声にエフェクトをかけて録音・保存、効果音のポン出しも" },
  { id: "webclipper", title: "Web魚拓", icon: "camera", description: "Webページを単一HTMLに固めて保存するクリッパー" },
  { id: "ebook", title: "電子書籍リーダー", icon: "book-open", description: "EPUBと漫画（CBZ）を本棚で読むリーダー" },
  { id: "model3d", title: "3Dモデル遊び場", icon: "boxes", description: "GLB/glTFモデルを表示して回して撮れる遊び場" },
  { id: "gadget", title: "ガジェットモニター", icon: "activity", description: "Web Serial / Bluetoothでセンサー値をグラフ表示" },
  { id: "appstudio", title: "ミニアプリ工房", icon: "blocks", description: "テンプレートとフォームでミニアプリを作ってJSONで配れる工房" },
  {
    id: "about",
    title: "About Web OS",
    icon: "info",
    description: "What this is and how it works",
  },
  // ---- 2026-11-24 追加の100アプリ（packs配下、遅延読み込み） ----
  { id: "expense", title: "家計簿", icon: "wallet", description: "支出の記録・カテゴリ別集計" },
  { id: "loan", title: "ローン計算", icon: "house", description: "元利均等の返済シミュレーション" },
  { id: "compound", title: "複利計算", icon: "trending-up", description: "積立と複利の成長シミュレーション" },
  { id: "taxcalc", title: "税金計算", icon: "receipt", description: "消費税と所得税の概算" },
  { id: "splitbill", title: "割り勘計算", icon: "hand-coins", description: "端数を丸めた割り勘" },
  { id: "discount", title: "割引計算", icon: "badge-percent", description: "％オフと二重割引の計算" },
  { id: "currency", title: "通貨換算", icon: "banknote", description: "実レートで主要通貨を換算（無料API・毎日更新）" },
  { id: "savings", title: "貯金プラン", icon: "piggy-bank", description: "目標額までの毎月積立額" },
  { id: "worldclock", title: "世界時計", icon: "earth", description: "世界の主要都市の現在時刻" },
              { id: "scicalc", title: "関数電卓", icon: "sigma", description: "三角関数・対数・累乗の計算" },
                  { id: "diff", title: "テキスト比較", icon: "git-compare", description: "行単位の差分チェック" },
    { id: "regex", title: "正規表現テスター", icon: "regex", description: "正規表現のマッチ確認" },
                { id: "hash", title: "ハッシュ生成", icon: "fingerprint", description: "SHA-1/256/384/512ハッシュ" },
              { id: "tdee", title: "消費カロリー計算", icon: "flame", description: "基礎代謝とTDEEの計算" },
      { id: "weightlog", title: "体重記録", icon: "clipboard-list", description: "毎日の体重とグラフ" },
    { id: "waterlog", title: "水分補給", icon: "droplets", description: "1日の水分量トラッカー" },
    { id: "breathing", title: "呼吸エクササイズ", icon: "wind", description: "ボックス呼吸のガイド" },
  { id: "habit", title: "習慣トラッカー", icon: "sprout", description: "習慣の継続記録と連続日数" },
  { id: "booklog", title: "読書記録", icon: "book-open", description: "読んだ本の記録と評価" },
      { id: "wareki", title: "和暦変換", icon: "scroll", description: "西暦⇔和暦と干支" },
        { id: "flashcards", title: "フラッシュカード", icon: "id-card", description: "暗記カードの作成と学習" },
            { id: "periodictable", title: "元素周期表", icon: "atom", description: "全118元素の周期表" },
  { id: "typingtest", title: "タイピングテスト", icon: "keyboard", description: "WPMと正確さの測定" },
  { id: "metronome", title: "メトロノーム", icon: "audio-lines", description: "BPMと拍子に合わせたクリック" },
  { id: "piano", title: "ピアノ", icon: "piano", description: "WebAudioピアノ鍵盤" },
  { id: "drumpad", title: "ドラムパッド", icon: "drum", description: "シンセドラムとデモビート" },
  { id: "tuner", title: "チューナー", icon: "audio-waveform", description: "マイクで音程を測定" },
    { id: "ambient", title: "環境音", icon: "waves", description: "雨・波などの合成環境音" },
  { id: "imgfilter", title: "画像フィルター", icon: "sparkles", description: "写真にフィルターを適用" },
  { id: "imgresize", title: "画像リサイズ", icon: "scaling", description: "サイズ変更とJPEG圧縮" },
  { id: "imgconvert", title: "画像形式変換", icon: "refresh-cw", description: "PNG/JPEG/WebP変換" },
  { id: "pixelart", title: "ドット絵エディタ", icon: "grid-2x2", description: "16×16ドット絵とPNG保存" },
    { id: "collage", title: "コラージュ作成", icon: "images", description: "複数画像をグリッド合成" },
            { id: "sudoku", title: "数独", icon: "table", description: "自動生成の数独パズル" },
      { id: "gomoku", title: "五目並べ", icon: "grip", description: "CPUと五目並べ対戦" },
            { id: "blackjack", title: "ブラックジャック", icon: "spade", description: "ディーラーと21対決" },
    { id: "omikuji", title: "おみくじ", icon: "gift", description: "今日の運勢を引く" },
      { id: "scoreboard", title: "スコアボード", icon: "trophy", description: "複数人の得点管理" },
  { id: "voicerec", title: "ボイスレコーダ", icon: "mic", description: "マイクで録音して再生" },
  { id: "tts", title: "テキスト読み上げ", icon: "volume-2", description: "文章を音声で読み上げ" },
  { id: "emoji", title: "絵文字ピッカー", icon: "smile", description: "検索してタップでコピー" },
  // ---- 2026-11-25 追加のゲーム18本（packs/games3・games4、遅延読み込み） ----
                                      // ---- 2026-11-25 追加のOS機能30個（packs/system2・system3・osapps・files2・media2・prod、遅延読み込み） ----
  { id: "users", title: "ユーザー", icon: "users", description: "複数ユーザーの作成・切替とパスワード管理" },
  { id: "sysmonitor", title: "システムモニタ", icon: "gauge", description: "メモリ・FPS・稼働時間の実測モニタ" },
  { id: "storageinfo", title: "ストレージ", icon: "hard-drive", description: "使用量とキー別のデータ内訳" },
  { id: "deviceinfo", title: "デバイス情報", icon: "smartphone", description: "端末・画面・GPUなどの実情報" },
  { id: "battery", title: "バッテリー", icon: "battery-full", description: "残量と充電状態（実値）" },
  { id: "network", title: "ネットワーク情報", icon: "wifi", description: "接続種別・応答時間・速度の実測" },
  { id: "vfiles", title: "仮想ファイル", icon: "database", description: "OS内蔵の仮想ファイルシステム" },
  { id: "trash", title: "ゴミ箱", icon: "trash-2", description: "削除したファイルの復元と完全削除" },
  { id: "ziptool", title: "ZIPツール", icon: "file-archive", description: "ZIPの作成と展開" },
  { id: "clipboardhist", title: "クリップボード履歴", icon: "clipboard-copy", description: "コピーしたテキストの履歴" },
  { id: "notifcenter", title: "通知センター", icon: "bell", description: "OS内通知の集約と履歴" },
  { id: "recentapps", title: "最近使ったアプリ", icon: "history", description: "使用履歴と頻度の表示" },
  { id: "quicksettings", title: "クイック設定", icon: "sliders-horizontal", description: "よく使う設定と画面制御のまとめ" },
  { id: "wallpapers", title: "壁紙スタジオ", icon: "wallpaper", description: "生成壁紙と画像壁紙の適用" },
  { id: "backup", title: "バックアップと復元", icon: "database-backup", description: "OSデータの書き出しと読み込み" },
  { id: "permissions", title: "権限マネージャ", icon: "shield", description: "カメラ・マイク等の許可状態" },
  { id: "sensors", title: "センサーと位置情報", icon: "compass", description: "傾き・加速度・GPSの実値" },
  { id: "avcheck", title: "カメラ・マイクチェック", icon: "webcam", description: "入出力デバイスの確認と音量テスト" },
  { id: "vault", title: "パスワード金庫", icon: "vault", description: "AES-GCM暗号化の資格情報保管" },
  { id: "pdfview", title: "PDFビューア", icon: "file-text", description: "PDFファイルを内蔵ビューアで表示" },
  { id: "imgview", title: "画像ビューア", icon: "zoom-in", description: "拡大・回転できる画像ビューア" },
  { id: "videoplayer", title: "動画プレイヤー", icon: "clapperboard", description: "端末内の動画ファイル再生" },
  { id: "audioplayer", title: "オーディオプレイヤー", icon: "headphones", description: "端末内の音声ファイル再生" },
  { id: "qrscan", title: "QRリーダー", icon: "scan-qr-code", description: "カメラと画像からQRを読み取り" },
  { id: "screenrec", title: "画面レコーダー", icon: "disc", description: "画面を録画してWebMで保存" },
  { id: "stickynotes", title: "付箋メモ", icon: "sticky-note", description: "色つき付箋のメモボード" },
  { id: "eyedropper", title: "スポイト", icon: "pipette", description: "画面上の色を取得（EyeDropper）" },
  { id: "speechmemo", title: "音声入力メモ", icon: "speech", description: "音声認識でメモを作成" },
  { id: "contacts", title: "連絡先", icon: "contact", description: "連絡先の管理とvCard入出力" },
  { id: "spreadsheet", title: "表計算ミニ", icon: "sheet", description: "数式対応の簡易スプレッドシート" },
  // ---- 2026-11-25 日次追加の4アプリ（packs/daily1、遅延読み込み） ----
  { id: "sokoban", title: "倉庫番", icon: "package", description: "箱を全部ゴールへ運ぶ古典パズル、全3面・戻す機能つき" },
  { id: "shoppinglist", title: "買い物リスト", icon: "shopping-cart", description: "個数・単価つき買い物メモ、合計見込みと購入済み集計" },
      // ---- 2026-11-29 日次追加の3アプリ（packs/daily2、遅延読み込み） ----
  { id: "fridge", title: "冷蔵庫・在庫メモ", icon: "boxes", description: "賞味期限つき在庫メモ、期限が近い順に並び期限切れを警告" },
  { id: "tournament", title: "トーナメント表", icon: "trophy", description: "参加者から勝ち抜き表を自動作成、シャッフル・不戦勝・優勝表示つき" },
    // ---- 2026-11-30 日次追加の3アプリ（packs/daily3、遅延読み込み） ----
    { id: "subsc", title: "サブスク管理", icon: "calendar-sync", description: "月額・年額の合計と次回更新日を管理、更新が近い順に並び7日以内を警告" },
    // ---- 2026-12-02 日次追加の3アプリ（packs/daily4、遅延読み込み） ----
      { id: "recipebox", title: "レシピボックス", icon: "chef-hat", description: "材料と手順を保存し、作る人数に合わせて材料の量を自動換算" },
  // ---- 2026-12-03 日次追加の3アプリ（packs/daily5、遅延読み込み） ----
  // medlog／packing は 400本化（newlife）で登録済みのため追加しない
  // （ID重複回避）。daily5 には時刻型の別実装も置いてあるが未登録。
        // ---- 2026-12-04 日次追加の3アプリ（packs/daily6、遅延読み込み） ----
        // ---- 2026-12-05 日次追加の3アプリ（packs/daily7、遅延読み込み） ----
      { id: "studylog", title: "学習記録", icon: "book-open", description: "科目ごとの学習時間を記録し、週間目標の達成率・連続学習日数・直近7日のグラフを表示" },
  // ---- 2026-12-06 日次追加の3アプリ（packs/daily8、遅延読み込み） ----
    { id: "vocab", title: "英単語帳", icon: "spell-check", description: "単語・意味・例文を登録し、フラッシュカードと4択クイズで学習、正答率と苦手単語を表示" },
  { id: "packlist", title: "持ち物リスト", icon: "backpack", description: "旅行・キャンプ・出張のテンプレートから持ち物リストを作り、カテゴリ別のチェックと進捗を管理" },
  // ---- 2026-12-07 日次追加の3アプリ（packs/daily9、遅延読み込み） ----
    { id: "kanban", title: "カンバンボード", icon: "layout-grid", description: "複数のボードと列・カードで仕事の流れを管理し、期限・色ラベル・ドラッグ移動とJSON書き出し／取り込みに対応" },
  { id: "mealplan", title: "週間献立プランナー", icon: "calendar-days", description: "月〜日の朝昼夜の献立と材料を決め、テンプレート一括入力と1週間分の材料を集計した買い物リストを作成" },
  // ---- 2026-12-08 日次追加の3アプリ（packs/daily10、遅延読み込み） ----
  { id: "mindmap", title: "マインドマップ", icon: "spline", description: "中心テーマから子ノードを枝分かれさせて考えを整理し、折りたたみ・アウトライン表示とJSON書き出し／取り込みに対応" },
      // ---- 2026-12-09 日次追加の3アプリ（packs/daily11、遅延読み込み） ----
        // ---- 2026-12-10 日次追加の3アプリ（packs/daily12、遅延読み込み） ----
        // ---- 2026-12-11 日次追加の3アプリ（packs/daily13、遅延読み込み） ----
      { id: "moonphase", title: "月齢カレンダー", icon: "moon", description: "日付ごとの月齢・月の形・輝面比と次の満月・新月を表示し、月表示カレンダーと観察記録に対応" },
  // ---- 2026-12-12 日次追加の3アプリ（packs/daily14、遅延読み込み） ----
        // ---- 2026-12-13 日次追加の3アプリ（packs/daily15、遅延読み込み） ----
        // ---- 2026-12-14 日次追加の3アプリ（packs/daily16、遅延読み込み） ----
        // ---- 2026-12-14 自己改善ループ追加の3アプリ（packs/daily17、遅延読み込み） ----
  { id: "poilog", title: "ポイ活記録", icon: "coins", description: "ポイントサイトやアプリで獲得したポイントを円換算レートつきで記録し、今月・累計・確定待ちの金額と月別の推移を集計" },
  { id: "furusato", title: "ふるさと納税シミュレーター", icon: "gift", description: "年収と家族構成から寄付上限の目安を計算し、今年寄付した自治体と金額を記録して残りの目安と上限までの進捗を表示" },
    // ---- 2026-12-14 自己改善ループ追加の3アプリ（packs/daily18、遅延読み込み） ----
        // ---- 2026-12-15 日次追加の3アプリ（packs/daily19、遅延読み込み） ----
        // ---- 2026-12-16 日次追加の3アプリ（packs/daily20、遅延読み込み） ----
        // ---- 2026-12-17 日次追加の3アプリ（packs/daily21、ハブ内セクションとして登録） ----
  // ---- 2026-12-19 日次追加の3アプリ（packs/daily22、遅延読み込み） ----
  { id: "daycounter", title: "記念日カウンター", icon: "calendar-heart", description: "誕生日や記念日・予定日を登録し、次の記念日までの日数と開始からの経過日数を表示（毎年繰り返し対応）" },
  { id: "sleepcalc", title: "睡眠サイクル計算", icon: "moon", description: "約90分の睡眠サイクルから、起きたい時刻に合わせた就寝時刻と寝る時刻に合わせた起床時刻を逆算" },
  { id: "decisionwheel", title: "ルーレット決定", icon: "dices", description: "候補を登録してルーレットを回して1つを選び、結果の履歴と当選候補の除外・シャッフルに対応" },
  // ---- 2026-12-21 日次追加の3アプリ（packs/daily23、遅延読み込み） ----
  { id: "postage", title: "郵便料金計算", icon: "mail", description: "郵便物の種類と重さから料金の目安を計算し、速達・特定記録の追加料金と複数通の合計を表示" },
  { id: "karaokelist", title: "カラオケ持ち歌帳", icon: "mic", description: "持ち歌をキー調整・点数・ジャンルつきで記録し、絞り込み・ランダム選曲・平均点と最高点の曲を表示" },
  { id: "mahjongscore", title: "麻雀点数計算", icon: "trophy", description: "翻・符・親子・ロン／ツモから点数と支払い内訳を計算し、満貫以上の役と計算履歴に対応" },
  // ---- 2026-12-23 日次追加の3アプリ（packs/daily24、遅延読み込み） ----
  { id: "dewpoint", title: "露点・結露チェッカー", icon: "droplets", description: "室温・湿度・表面温度から露点・絶対湿度・湿球温度と結露の危険度、余裕2℃の湿度上限・必要な表面温度を計算し、条件を記録" },
  { id: "parkingfee", title: "駐車料金計算", icon: "car", description: "入庫・出庫時刻と単位料金・無料時間・24時間上限・提携割引から駐車料金の合計と内訳、あと何分で上がるかを計算し、料金を記録" },
  { id: "haikucount", title: "俳句音数チェッカー", icon: "pen-line", description: "俳句・川柳・短歌の音数を数えて字余り・字足らず、切れ字と季語の候補を表示し、作品を保存" },
  // ---- 2026-12-25 日次追加の3アプリ（packs/daily25、遅延読み込み） ----
  { id: "otoshidama", title: "お年玉配分プランナー", icon: "gift", description: "渡す相手と年齢を登録し、年齢帯ごとの金額で合計・予算との差・用意する紙幣の内訳を計算（個別金額・渡し済み管理対応）" },
  { id: "dofcalc", title: "被写界深度計算", icon: "camera", description: "センサーサイズ・焦点距離・絞り・撮影距離からピント範囲（近端〜遠端）と過焦点距離を計算し、条件を記録" },
  { id: "bpmdelay", title: "BPMディレイ計算", icon: "audio-lines", description: "BPMから付点・3連符を含む音符ごとのディレイ時間とLFO周波数を計算（タップテンポ・お気に入り保存対応）" },
  // ---- 2026-12-27 日次追加の3アプリ（packs/daily26、遅延読み込み） ----
  { id: "evrange", title: "EV航続・充電計算", icon: "zap", description: "電池容量・電費・外気温から航続距離の目安と、充電器の出力から充電時間・途中の充電回数を計算し記録" },
  { id: "bakerspercent", title: "パン生地配合計算", icon: "chef-hat", description: "粉を100%としたベーカーズ%で水・塩・イースト等のグラム数を計算し、生地合計からの逆算と配合の保存に対応" },
  { id: "fukubukuro", title: "福袋損得計算", icon: "shopping-bag", description: "福袋の価格と中身の定価・自分で使う価値の割合から、定価合計と自分にとっての価値の両方で損得を計算" },
  // ---- 2026-12-29 日次追加の3アプリ（packs/daily27、遅延読み込み） ----
  { id: "thawtime", title: "解凍時間計算", icon: "timer", description: "食品の種類・重さ・厚さ・解凍方法から解凍にかかる時間の幅と、今始めると終わる頃を計算し記録" },
  { id: "pipefreeze", title: "水道凍結チェッカー", icon: "thermometer", description: "最低気温・氷点下の時間・配管の場所と保温から凍結リスクを判定し、水を流し続ける場合の水量・水道代と対策チェックリストを表示" },
  { id: "sobaamount", title: "年越しそば量計算", icon: "chef-hat", description: "大人・子どもの人数と麺の形・食べる量からそばの目安・買う袋数・余りと、つゆの原液と水の量を計算" },
  // ---- 2026-12-31 日次追加の3アプリ（packs/daily28、遅延読み込み） ----
  { id: "mochicalc", title: "餅つき・切り餅計算", icon: "party-popper", description: "もち米の量からつき上がり・鏡餅を除いた切り餅の個数・升換算・1個のカロリーと、人数と日数から必要なもち米を逆算" },
  { id: "sunrise", title: "日の出・日の入り計算", icon: "cloud-sun", description: "日付と場所（プリセット・緯度経度）から日の出・南中・日の入り・昼の長さを計算し記録" },
  { id: "karuta", title: "百人一首かるた", icon: "book-open", description: "よく知られた24首から毎回10問、上の句（読み上げ付き）から下の句を選ぶクイズ。自己ベスト保存対応" },
        // ---- Scratch（公式エディタをプロキシ経由で表示） ----
  { id: "scratch", title: "Scratch", icon: "blocks", description: "ブロックを組んでスプライトを動かすビジュアルプログラミング（公式Scratchエディタ、.sb3保存可）" },
  { id: "oonabe", title: "大鍋チャーハン", icon: "chef-hat", description: "大きな鍋でチャーハンを炒めまくるHTML5ゲーム（unboring-studio）" },
  // ---- AI系（おちゃこAI／おちゃ導線／翻訳） ----
  { id: "ochako", title: "おちゃこAI", icon: "bot", description: "自作AI「おちゃこ」とのチャット（公開サイトをそのまま表示、ブラウザ内で推論）" },
  { id: "ocha", title: "Muse", icon: "messages-square", description: "Muse（muse.ai）をこのウィンドウ内で開く" },
  { id: "translate", title: "翻訳", icon: "languages", description: "音声入力対応のリアルタイム翻訳（MyMemory・無料・キー不要）、日⇔英ほか14言語、読み上げ付き" },
  // ---- Webサービス専用アプリ22本（実サービスをプロキシ経由で表示、汎用ServiceApp） ----
  { id: "youtube", title: "YouTube", icon: "play", description: "検索と動画再生ができる実アプリ" },
  { id: "youtubemusic", title: "YouTube Music", icon: "music", description: "YouTube Musicをこのウィンドウ内で開く" },
  { id: "x", title: "X", icon: "x", description: "公開ポスト・プロフィール・トレンドをログインなしで見る実アプリ（登録不要、閲覧専用）" },
  { id: "instagram", title: "Instagram", icon: "camera", description: "ログインなしで公開投稿・リールを見られる実アプリ（おすすめ／検索／URL指定）" },
  { id: "tiktok", title: "TikTok", icon: "music", description: "ログインなしでおすすめ動画をスクロール視聴できる実アプリ（URL貼り付け再生も可）" },
  { id: "chatgpt", title: "ChatGPT", icon: "bot", description: "ChatGPTをこのウィンドウ内で開く（ログイン完了は保証しません）" },
  { id: "twitch", title: "Twitch", icon: "clapperboard", description: "公式埋め込みプレイヤーでライブ・動画・クリップを視聴する実アプリ（登録不要、検索はClient ID待ち）" },
  { id: "mercari", title: "メルカリ", icon: "shopping-bag", description: "メルカリをこのウィンドウ内で開く（閲覧中心）" },
  { id: "spotify", title: "Spotify", icon: "audio-lines", description: "公式埋め込みプレイヤーで曲・アルバム・プレイリストを再生する実アプリ（登録不要）" },
  { id: "googlemaps", title: "Google マップ", icon: "map", description: "キーなし埋め込み地図で場所と経路を表示する実アプリ（登録不要）" },
  { id: "gmail", title: "Gmail", icon: "mail", description: "Gmailをこのウィンドウ内で開く（Googleのログイン画面まで）" },
  { id: "googledrive", title: "Google ドライブ", icon: "hard-drive", description: "Google ドライブをこのウィンドウ内で開く（Googleのログイン画面まで）" },
  { id: "wikipedia", title: "Wikipedia", icon: "book-open", description: "記事を検索・閲覧する実アプリ" },
  { id: "github", title: "GitHub", icon: "git-compare", description: "リポジトリやコードを検索・閲覧する実アプリ" },
  { id: "amazon", title: "Amazon.co.jp", icon: "package", description: "Amazonの公開ページから商品を検索・表示する実アプリ（登録不要、購入はAmazonで）" },
  { id: "niconico", title: "ニコニコ動画", icon: "monitor", description: "公式検索APIで動画を探し公式埋め込みプレイヤーで再生する実アプリ（登録不要）" },
  { id: "pixiv", title: "pixiv", icon: "palette", description: "pixivをこのウィンドウ内で開く（閲覧中心）" },
  { id: "note", title: "note", icon: "notebook-pen", description: "noteをこのウィンドウ内で開く（閲覧可）" },
  { id: "yahoo", title: "Yahoo! JAPAN", icon: "scroll", description: "Yahoo!ニュースの公式フィードで見出しと記事本文を読む実アプリ（登録不要）" },
  { id: "reddit", title: "Reddit", icon: "messages-square", description: "Redditをこのウィンドウ内で開く（閲覧中心）" },
  { id: "discord", title: "Discord", icon: "messages-square", description: "Discordをこのウィンドウ内で開く（ログイン完了は保証しません）" },
  { id: "uwakijinmon", title: "浮気した夫に全部吐かせる", icon: "eye", description: "尋問ゲームをこのウィンドウ内で開く（プロキシ経由）" },
  { id: "bluesky", title: "Bluesky", icon: "bird", description: "公開フィード・検索・プロフィールを見る実アプリ" },
  { id: "poki", title: "Poki", icon: "gamepad-2", description: "無料ブラウザゲームが遊べるPokiをこのウィンドウ内で開く（登録不要）" },
  // ---- 2026-12-22 Webプロキシ（URLを入れるとプロキシ経由で表示する専用アプリ） ----
  { id: "webproxy", title: "Webプロキシ", icon: "shield", description: "URLを入れるとプロキシ経由でサイトを表示。そのままでは開けないサイトの回避・確認に" },
  { id: "beatmaker", title: "ビートメーカー", icon: "drum", description: "4トラック16ステップとBPMでビートを作成" },
    { id: "whitegen", title: "ノイズ生成", icon: "waves", description: "ホワイト／ピンク／ブラウン／雨音風ノイズを再生" },
        { id: "slideshow", title: "スライドショー", icon: "images", description: "複数画像を間隔設定つきで自動再生・全画面表示" },
  { id: "photoframe", title: "フォトフレーム", icon: "image", description: "写真の背景に時刻と日付を表示する時計フレーム" },
      { id: "mirror", title: "ミラー", icon: "square-dashed", description: "カメラ映像を左右反転し明るさと枠色を調整" },
  { id: "nightlight", title: "ナイトライト", icon: "moon", description: "色と明るさを選べる画面ライトとスリープタイマー" },
  { id: "flashlight", title: "懐中電灯", icon: "flashlight", description: "画面を白く光らせるライトとSOSモールス点滅" },
  { id: "magnifier", title: "拡大鏡", icon: "zoom-in", description: "カメラ映像を最大5倍ズームとフリーズ表示" },
  { id: "teleprompter", title: "プロンプター", icon: "scroll", description: "原稿を大文字で自動スクロール・左右反転表示" },
          { id: "stretch", title: "ストレッチ", icon: "person-standing", description: "部位別の手順と秒数タイマーでストレッチ" },
  { id: "workoutlog", title: "筋トレ記録", icon: "activity", description: "種目・回数・セット・重量を記録し合計を表示" },
        { id: "sleeplog", title: "睡眠記録", icon: "moon", description: "就寝・起床から睡眠時間と直近平均を記録" },
            { id: "calog", title: "カロリー記録", icon: "apple", description: "食事のカロリーと目標比を記録" },
                                            { id: "decibel", title: "デシベル測定", icon: "volume-2", description: "マイク入力から平均・最大つきで音量の目安を表示" },
  { id: "level", title: "水平器", icon: "gauge", description: "端末の傾きセンサーで前後・左右の傾きを表示" },
  { id: "compass", title: "コンパス", icon: "compass", description: "方位センサーで方位角と方角を表示" },
  { id: "ruler", title: "画面定規", icon: "ruler", description: "DPI調整つきで画面上に15cmの定規を表示" },
                                                                { id: "fishing", title: "釣り", icon: "waves", description: "バーを緑ゾーンで止めて魚を釣り図鑑を完成させる" },
            { id: "farming", title: "農場クリック", icon: "sprout", description: "作物を植えて育て収穫・販売し畑を拡張する" },
        { id: "tetris", title: "テトリス風ブロック落とし", icon: "blocks", description: "ブロックを積みライン消しでスコアとレベルが上がる落としパズル" },
        { id: "sevens", title: "7並べ", icon: "club", description: "7からカードを並べる4人対戦、パス4回で脱落" },
  { id: "chess", title: "チェス", icon: "crown", description: "合法手だけ動かせるCPU対戦チェス、昇格は自動クイーン" },
        { id: "aquarium", title: "水槽", icon: "droplets", description: "魚が泳ぎ餌を追う水槽、魚の追加と餌やりができる" },
    { id: "fireworks", title: "花火", icon: "sparkles", description: "タップで打ち上げ花火が開く、自動打ち上げもできる花火玩具" },
                  { id: "fortune", title: "今日の占い", icon: "sparkles", description: "総合・金運・恋愛・仕事運とラッキーアイテムを毎日占う" },
        { id: "janken", title: "じゃんけん", icon: "puzzle", description: "CPUとじゃんけん対戦、連勝記録と対戦履歴を表示" },
                                        { id: "medlog", title: "服薬記録", icon: "clipboard-list", description: "薬名とタイミングを登録し服用済みと過去7日の履歴を記録" },
  { id: "diary", title: "日記", icon: "notebook-pen", description: "日付・気分つきで日記を書き、検索・編集できる日記帳" },
                        { id: "emergency", title: "防災メモ", icon: "shield-check", description: "非常持ち出し品チェック、避難場所と家族の緊急連絡先" },
    { id: "trashday", title: "ゴミ出しカレンダー", icon: "trash-2", description: "ゴミの種類と曜日を登録し今日・明日のゴミ出しを表示" },
                    { id: "salary", title: "給与・時給計算", icon: "banknote", description: "時給・勤務時間・残業から月給と手取り目安" },
  {
    id: "gamebox",
    title: "ミニゲームボックス",
    icon: "gamepad-2",
    description: "小さなゲーム70本をまとめたゲーム集。選んでそのまま遊べます",
  },
  {
    id: "craftcalc",
    title: "手芸計算ボックス",
    icon: "scissors",
    description: "毛糸・布・レジン・キャンドル・石けん・ビーズなど、手芸の材料計算と編み物カウンター",
  },
  {
    id: "mathtools",
    title: "数学ツールボックス",
    icon: "sigma",
    description: "分数・方程式・素数・行列・統計など、数学の計算ツール集",
  },
  {
    id: "convbox",
    title: "単位・換算ボックス",
    icon: "ruler",
    description: "角度・圧力・エネルギーの変換と、料理・靴サイズ・ペット年齢・時差の換算",
  },
  {
    id: "learnbox",
    title: "まなびボックス",
    icon: "book-open",
    description: "教科別のクイズと学習小物をまとめた学習ボックス",
  },
  {
    id: "fortunebox",
    title: "占いボックス",
    icon: "sparkles",
    description: "タロット・星座・血液型・夢占いなど、占いと診断をまとめたボックス",
  },
  {
    id: "funbox",
    title: "お楽しみボックス",
    icon: "party-popper",
    description: "くじ引き・あみだくじ・ビンゴ・チーム分けなど、遊びと抽選の小物集",
  },
  {
    id: "healthbox",
    title: "健康ノート",
    icon: "heart-pulse",
    description: "血圧・体温・歩数などの記録と、健康の計算・小物をまとめたノート",
  },
  {
    id: "lifebox",
    title: "くらしノート",
    icon: "house",
    description: "献立・持ち物・各種の記録メモなど、くらしの小物をまとめたノート",
  },
  {
    id: "moneybox",
    title: "お金ツールボックス",
    icon: "banknote",
    description: "単価くらべ・割り勘精算・借入返済など、お金の計算と記録の小物集",
  },
  {
    id: "devbox",
    title: "開発ツールボックス",
    icon: "hammer",
    description: "UUID・Base64・サブネット計算など、開発の小物ツールをまとめたボックス",
  },
  {
    id: "textbox",
    title: "テキスト小物ボックス",
    icon: "notebook-pen",
    description: "単語頻度・かな変換・モールス信号など、テキスト変換の小物集",
  },
  {
    id: "timebox",
    title: "時計小物ボックス",
    icon: "alarm-clock",
    description: "カウントダウン・年齢計算・マルチタイマーなど、時間まわりの小物集",
  },
  {
    id: "musicbox",
    title: "音楽小物ボックス",
    icon: "music",
    description: "カリンバ・ウクレレ・シンセパッドなど、音楽の小物楽器と道具集",
  },
  {
    id: "imagebox",
    title: "画像小物ボックス",
    icon: "image",
    description: "ドット絵カメラ・画像スタンプ・色混合など、画像の小物集",
  },
];

/**
 * Cloudflare-only flavor: Discord is excluded from the catalogue —
 * its initial load fails with a UV error on the CF-only route
 * (2026-12-03, see services.ts). Every surface (desktop / Start /
 * taskbar / phone home / App Store) derives from APPS, so this one
 * filter removes it everywhere; a stored "discord" id in an existing
 * CF user's installed list simply matches no app and renders
 * nowhere. Main build unaffected.
 * ChatGPT was excluded the same way from 2026-11-27 (it never loaded
 * through the CF Worker egress), but the user reversed that call on
 * 2026-12-08 ("ChatGPT アプリ入れて"), so it ships on CF again.
 */
/**
 * Lite flavor (2026-11-28): the heavyweight apps are excluded from
 * the catalogue — Linux (v86: xterm in the main bundle, the libv86
 * chunk, the 4 MB runtime and the 56 MB ISO), the two creator
 * studios (large bundled apps with large dictionaries) and Scratch
 * (the official editor is heavy even through the proxy). Same
 * mechanics as the CF chatgpt filter above: every surface derives
 * from APPS, and a stored id in an existing lite user's installed
 * list simply matches no app. The main and CF builds are unaffected.
 * Desktop.tsx still references the components, but the lite build
 * aliases those modules to a stub (vite.lite.config.ts), so their
 * code never enters the lite bundle.
 */
export const LITE_EXCLUDED_IDS: ReadonlySet<string> = new Set([
  "linux",
  "android",
  "devstudio",
  "musicstudio",
  "scratch",
]);

export const APPS: AppDef[] = APPS_RAW.filter(
  (a) => !(IS_CF_FLAVOR && a.id === "discord"),
)
  .filter((a) => !(IS_LITE_FLAVOR && LITE_EXCLUDED_IDS.has(a.id)))
  .map((a) => ({ ...a, version: appVersion(a.id) }));

/* ---------------- hidden apps (2026-12-13) ----------------
 * Apps that ship in the build but are NOT part of the public
 * catalogue: because they live outside APPS, the store, Spotlight
 * and every other APPS enumeration never surface them.
 * lib/supporterRewards unlocks them per device (ad-gate reward);
 * the launcher surfaces that opt in (Desktop / StartMenu /
 * PhoneShell) append them to their installed-app lists only
 * while unlocked, and appById resolves them so windows, icons
 * and titles work once installed. Version registration follows
 * the normal practice (appVersions.ts). */
const HIDDEN_APPS_RAW: Omit<AppDef, "version">[] = [
  {
    id: "supporterroom",
    title: "サポーターの小部屋",
    icon: "gift",
    description: "広告を見て応援してくれた人だけの小部屋。おみくじでポイントが貯まる",
  },
  // 2026-12-16: the standalone Pro unlock window. Not a reward —
  // it is the dedicated target of the shell banner's "Pro を
  // 有効化" button, which previously opened the Muse app and
  // read as a wrong-app jump. Opened only via that route (and
  // any future activation route); never listed anywhere.
  {
    id: "rxpanel",
    title: "Pro を有効化",
    icon: "sparkles",
    description: "Pro の有効化（タスク達成・広告ゲート・所有者）",
  },
];

export const HIDDEN_APPS: AppDef[] = HIDDEN_APPS_RAW.map((a) => ({
  ...a,
  version: appVersion(a.id),
}));

/* ---------------- ジャンル（アプリストアの分類） ---------------- */
export interface GenreDef {
  id: string;
  label: string;
  icon: string;
}

export const GENRES: GenreDef[] = [
  { id: "game", label: "ゲーム", icon: "gamepad-2" },
  { id: "money", label: "お金・家計", icon: "banknote" },
  { id: "time", label: "時間・日付", icon: "alarm-clock" },
  { id: "calc", label: "計算", icon: "calculator" },
  { id: "text", label: "テキスト", icon: "notebook-pen" },
  { id: "dev", label: "開発・ツール", icon: "hammer" },
  { id: "health", label: "健康", icon: "heart-pulse" },
  { id: "life", label: "暮らし", icon: "house" },
  { id: "learn", label: "学び", icon: "book-open" },
  { id: "music", label: "音楽", icon: "music" },
  { id: "image", label: "画像・カメラ", icon: "image" },
  { id: "fun", label: "お楽しみ", icon: "party-popper" },
  { id: "system", label: "システム", icon: "settings" },
  { id: "ai", label: "AI", icon: "bot" },
  { id: "web", label: "Webサービス", icon: "globe" },
];

const GENRE_GROUPS: Record<string, string[]> = {
  game: [
    "minesweeper", "snake", "game2048", "memory", "breakout", "othello",
    "sudoku",
    "gomoku",     "blackjack",               ],
  money: ["expense", "loan", "compound", "taxcalc", "splitbill", "discount", "currency", "savings"],
  time: ["clock", "calendar", "pomodoro", "worldclock"],
  calc: ["calculator", "unitconverter", "scicalc"],
  text: ["notepad", "markdown", "texttools", "diff", "regex"],
  dev: ["codeeditor", "jsonformatter", "devconsole", "passwordgen", "qrcode", "colortools", "hash"],
  health: ["bmi", "tdee", "weightlog", "waterlog", "breathing"],
  life: ["todo", "weather", "habit", "booklog", "wareki"],
  learn: ["flashcards", "periodictable", "typingtest"],
  music: ["music", "metronome", "piano", "drumpad", "tuner", "ambient"],
  image: ["photos", "paint", "camera", "imgfilter", "imgresize", "imgconvert", "pixelart", "collage"],
  fun: ["dice", "omikuji", "scoreboard", "voicerec", "tts", "emoji"],
  system: [
    "browser", "appstore", "linux", "android", "terminal", "files", "settings", "taskmanager", "about", "feedback",
    "users", "sysmonitor", "storageinfo", "deviceinfo", "battery", "network", "vfiles",
    "trash", "ziptool", "clipboardhist", "notifcenter", "recentapps", "quicksettings",
    "wallpapers", "backup", "permissions", "sensors", "avcheck", "vault", "pdfview",
    "screenrec", "qrscan", "stickynotes", "speechmemo",
  ],
};

// 2026-11-25 OS機能30個のうち、システム以外へ割り当てるもの
GENRE_GROUPS.image.push("imgview", "eyedropper", "videoplayer");
GENRE_GROUPS.image.push("snip");
GENRE_GROUPS.music.push("audioplayer");
GENRE_GROUPS.life.push("contacts");
GENRE_GROUPS.calc.push("spreadsheet");
// 2026-11-25 日次追加分
GENRE_GROUPS.game.push("sokoban");
GENRE_GROUPS.game.push("oonabe");
GENRE_GROUPS.system.push("whatsnew");
GENRE_GROUPS.life.push("shoppinglist");
GENRE_GROUPS.dev.push("devstudio");
GENRE_GROUPS.life.push("fridge");
GENRE_GROUPS.fun.push("tournament");
// 2026-11-30 日次追加分
GENRE_GROUPS.money.push("subsc");
GENRE_GROUPS.music.push("musicstudio");
// 2026-12-02 日次追加分
GENRE_GROUPS.life.push("recipebox");
// 2026-12-03 日次追加分
// 2026-12-04 日次追加分
// 2026-12-05 日次追加分
GENRE_GROUPS.learn.push("studylog");
// 2026-12-06 日次追加分
GENRE_GROUPS.learn.push("vocab");
GENRE_GROUPS.life.push("packlist");
// 2026-12-07 日次追加分
GENRE_GROUPS.life.push("kanban"); // ジャンルに prod は無く、prodパックの contacts と同じく life 分類
GENRE_GROUPS.life.push("mealplan");
// 2026-12-08 日次追加分
GENRE_GROUPS.life.push("mindmap"); // 思考整理ツール。prod は無く、kanban と同じく life 分類
// 2026-12-09 日次追加分
// 2026-12-10 日次追加分
// 2026-12-11 日次追加分
GENRE_GROUPS.life.push("moonphase");
// 2026-12-13 Wave 2.6（資金調達）: 応援ページはシステム扱い（フィードバックと同じ棚）
GENRE_GROUPS.system.push("support");
GENRE_GROUPS.system.push("achievements");
GENRE_GROUPS.system.push("aiconcierge");
// 2026-12-18 feature batch A-1: routines are an OS capability.
GENRE_GROUPS.system.push("routines");
// 2026-12-13 Wave 4：新規アプリの棚
GENRE_GROUPS.image.push("mediaconvert", "whiteboard");
GENRE_GROUPS.system.push("pdfworkbench", "airdrop", "remote");
GENRE_GROUPS.game.push("emulator", "party");
GENRE_GROUPS.life.push("rss");
GENRE_GROUPS.text.push("slides");
// 2026-12-13 Wave 5：新規アプリの棚
GENRE_GROUPS.image.push("videoeditor", "model3d");
GENRE_GROUPS.fun.push("voicechanger");
GENRE_GROUPS.system.push("webclipper");
GENRE_GROUPS.life.push("ebook");
GENRE_GROUPS.dev.push("gadget", "appstudio");
// 2026-12-13 日次追加分
// 2026-12-14 日次追加分
// 2026-12-15 日次追加分
// 2026-12-16 日次追加分
// 2026-12-14 自己改善ループ追加分
GENRE_GROUPS.money.push("poilog");
GENRE_GROUPS.money.push("furusato");
// Scratch は学び（教育・プログラミング）
GENRE_GROUPS.learn.push("scratch");
// Chromebookモードの2本（2026-12-02）: システム扱い
GENRE_GROUPS.system.push("keyboardshortcuts", "explore");
// AI系アプリ
GENRE_GROUPS.ai = ["ochako", "ocha", "translate", "offlineai"];
// Webサービス専用アプリ22本
GENRE_GROUPS.web = [
  "youtube", "youtubemusic", "x", "instagram", "tiktok", "chatgpt", "twitch", "mercari",
  "spotify", "googlemaps", "gmail", "googledrive", "wikipedia", "github",
  "amazon", "niconico", "pixiv", "note", "yahoo", "reddit", "bluesky", "discord", "poki", "webproxy",
];

// 2026-11-30 400本化 newcalc
GENRE_GROUPS.money.push("salary");

// 2026-11-30 400本化 newlife
GENRE_GROUPS.life.push("medlog", "diary", "emergency", "trashday");

// 2026-11-30 400本化 newfun
GENRE_GROUPS.fun.push("fortune", "janken");

// 2026-11-30 400本化 newgame1
GENRE_GROUPS.game.push("tetris", "sevens", "chess", "aquarium", "fireworks");
// 浮気した夫に全部吐かせる (2026-12-11): a proxy-wrapper app, but
// its content is a game, so it shelves with the games.
GENRE_GROUPS.game.push("uwakijinmon");

// 2026-11-30 400本化 newgame2
GENRE_GROUPS.game.push("fishing", "farming");

// 2026-11-30 400本化 newlearn

// 2026-11-30 400本化 newtool
GENRE_GROUPS.system.push("decibel", "level", "compass", "ruler");

// 2026-11-30 400本化 newhealth
GENRE_GROUPS.health.push("stretch", "workoutlog", "sleeplog", "calog");

// 2026-11-30 400本化 newmedia
GENRE_GROUPS.music.push("beatmaker", "whitegen");
GENRE_GROUPS.image.push("slideshow", "photoframe", "mirror");
GENRE_GROUPS.system.push("nightlight", "flashlight", "magnifier");
GENRE_GROUPS.text.push("teleprompter");

// 2026-12-14 Wave 10（日常体験の磨き込みと収録拡充）
GENRE_GROUPS.calc.push("hubcalc");
// 2026-12-15 Wave 11: the genre shelves live in the genre they collect.
GENRE_GROUPS.game.push("hubgame");
GENRE_GROUPS.life.push("hublife");
GENRE_GROUPS.text.push("hubtext");
GENRE_GROUPS.dev.push("hubdev");
GENRE_GROUPS.learn.push("hublearn");
GENRE_GROUPS.system.push("keywallet", "hintseed");
GENRE_GROUPS.money.push("docs3");
GENRE_GROUPS.learn.push("quizlab");
GENRE_GROUPS.life.push("majority", "topicwatch", "sellassist");
GENRE_GROUPS.health.push("deskbreak");
GENRE_GROUPS.text.push("namebuilder");

// 2026-12-16 カタログ統合：小粒アプリをまとめたハブ15本
GENRE_GROUPS.game.push("gamebox");
GENRE_GROUPS.calc.push("craftcalc");
GENRE_GROUPS.calc.push("mathtools");
GENRE_GROUPS.calc.push("convbox");
GENRE_GROUPS.learn.push("learnbox");
GENRE_GROUPS.fun.push("fortunebox");
GENRE_GROUPS.fun.push("funbox");
GENRE_GROUPS.health.push("healthbox");
GENRE_GROUPS.life.push("lifebox");
GENRE_GROUPS.money.push("moneybox");
GENRE_GROUPS.dev.push("devbox");
GENRE_GROUPS.text.push("textbox");
GENRE_GROUPS.time.push("timebox");
GENRE_GROUPS.music.push("musicbox");
GENRE_GROUPS.image.push("imagebox");

// 2026-12-27: daily23〜26 の棚割り（未割当でシステム扱いだった分を含む）
GENRE_GROUPS.life.push("postage", "evrange", "bakerspercent");
GENRE_GROUPS.fun.push("karaokelist");
GENRE_GROUPS.game.push("mahjongscore");
GENRE_GROUPS.calc.push("dewpoint", "parkingfee", "dofcalc");
GENRE_GROUPS.text.push("haikucount");
GENRE_GROUPS.money.push("otoshidama", "fukubukuro");
GENRE_GROUPS.music.push("bpmdelay");
// 2026-12-29: daily27 の棚割り
GENRE_GROUPS.life.push("thawtime", "sobaamount");
GENRE_GROUPS.calc.push("pipefreeze");
// 2026-12-31: daily28 の棚割り
GENRE_GROUPS.life.push("mochicalc");
GENRE_GROUPS.calc.push("sunrise");
GENRE_GROUPS.fun.push("karuta");

const GENRE_OF: Record<string, string> = {};
for (const [genre, ids] of Object.entries(GENRE_GROUPS)) {
  for (const id of ids) GENRE_OF[id] = genre;
}

export function genreOf(id: string): string {
  return GENRE_OF[id] ?? "system";
}

export function genreDef(id: string): GenreDef {
  return GENRES.find((g) => g.id === id) ?? GENRES[GENRES.length - 1];
}

export function appById(id: string): AppDef {
  return (
    APPS.find((a) => a.id === id) ??
    HIDDEN_APPS.find((a) => a.id === id) ??
    APPS[APPS.length - 1]
  );
}

/**
 * Extra search terms per app (common English names / synonyms), so
 * the App Store and taskbar searches find apps by more than their
 * Japanese title — e.g. "calculator" must find 電卓 (audit
 * 2026-11-27). Keyed by app id; values are matched case-insensitively
 * as substrings, same as the title.
 */
export const SEARCH_ALIASES: Record<string, string[]> = {
  calculator: ["calculator", "calc", "計算機", "けいさんき"],
  scicalc: ["scientific calculator", "calculator", "関数電卓"],
  notepad: ["notepad", "memo", "notes", "text editor", "メモ", "めも"],
  clock: ["clock", "timer", "stopwatch", "alarm", "時計", "とけい", "アラーム", "ストップウォッチ"],
  worldclock: ["world clock", "clock", "世界時計", "海外の時間"],
  calendar: ["calendar", "schedule", "予定表", "スケジュール", "予定"],
  weather: ["weather", "forecast", "hourly", "天気予報", "てんき"],
  music: ["music", "player", "audius", "ミュージック", "おんがく"],
  photos: ["photos", "gallery", "pictures", "写真", "アルバム", "しゃしん"],
  camera: ["camera", "photo"],
  files: ["files", "file manager", "explorer", "folder", "フォルダ"],
  settings: ["settings", "preferences", "config", "セッティング", "環境設定", "せってい"],
  keyboardshortcuts: ["keyboard shortcuts", "shortcuts", "hotkeys"],
  explore: ["explore", "tips", "how to", "guide", "help"],
  browser: ["browser", "web", "internet", "chrome", "safari", "edge", "firefox", "ブラウザ", "ウェブ", "インターネット", "ネット", "ぶらうざ", "ブラ", "クローム"],
  terminal: ["terminal", "console", "shell", "command", "コマンドライン", "コマンド"],
  paint: ["paint", "drawing", "draw", "お絵描き", "おえかき", "らくがき"],
  mail: ["mail", "email", "メール"],
  appstore: ["app store", "store", "apps", "ストア", "アプリストア"],
  taskmanager: ["task manager", "tasks", "タスクマネージャー"],
  minesweeper: ["minesweeper", "game", "マインスイーパー"],
  chatgpt: ["chatgpt", "gpt", "ai", "chat"],
  discord: ["discord", "chat", "voice chat", "community", "ディスコード"],
  instagram: ["instagram", "insta", "インスタ"],
  tiktok: ["tiktok", "tik tok", "ティックトック"],
  youtube: ["youtube", "video", "ユーチューブ"],
  x: ["twitter", "x", "ツイッター"],
  fridge: ["fridge", "food stock", "expiry", "refrigerator"],
  tournament: ["tournament", "bracket", "knockout"],
  subsc: ["subscription", "subscriptions", "subsc", "recurring"],
  recipebox: ["recipe box", "recipes", "cookbook", "ingredients"],
  studylog: ["study log", "study tracker", "study time", "learning log", "study record"],
  // B01（calc/text パック）の未整備分（2026-12-05）
  diff: ["diff", "text diff", "compare text", "difference"],
  regex: ["regex", "regular expression", "regex tester"],
  medlog: ["medication reminder", "medicine tracker", "medication", "medicine", "pill reminder"],
  expense: ["expense", "budget", "household", "家計", "かけいぼ"],
  habit: ["habit", "tracker", "streak"],
  flashcards: ["flashcards", "study", "cards"],
  metronome: ["metronome", "bpm", "tempo"],
  pomodoro: ["pomodoro", "focus", "timer", "集中タイマー"],
  todo: ["todo", "tasks", "checklist", "やること", "やることリスト", "タスク"],
  spreadsheet: ["spreadsheet", "sheet", "excel", "表計算", "エクセル"],
  contacts: ["contacts", "address book", "連絡先", "アドレス帳"],
  dice: ["dice", "roulette", "lottery", "サイコロ", "ルーレット"],
  sudoku: ["sudoku", "puzzle", "ナンプレ"],
  currency: ["currency", "exchange", "fx", "為替"],
  passwordgen: ["password", "generator", "パスワード", "ぱすわーど"],
  qrcode: ["qr", "qr code", "キューアール", "QRコード"],
  markdown: ["markdown", "md", "マークダウン"],
  jsonformatter: ["json", "formatter"],
  devconsole: ["console", "devtools", "developer console", "javascript", "repl", "コンソール", "開発者"],
  ocha: ["muse", "muse.ai", "chat"],
  // 2026-12-06: 未整備だった全アプリへの英語別名（機械的に洗い出し）
  whatsnew: ["what's new", "new features", "updates"],
  linux: ["linux", "v86", "virtual machine", "リナックス"],
  android: ["android", "apk", "lineageos", "wasmdroid", "アンドロイド"],
  codeeditor: ["code editor", "editor", "source code", "エディタ"],
  devstudio: ["dev studio", "developer studio", "ide"],
  musicstudio: ["music studio", "daw", "music production"],
  snake: ["snake game", "snake", "へび"],
  game2048: ["2048", "2048 game", "number puzzle"],
  memory: ["memory game", "concentration", "matching cards", "神経衰弱", "しんけいすいじゃく", "ペア合わせ"],
  breakout: ["breakout", "brick breaker", "arkanoid"],
  othello: ["othello", "reversi", "リバーシ"],
  unitconverter: ["unit converter", "unit conversion", "measurement converter", "単位変換", "換算"],
  bmi: ["bmi", "body mass index", "bmi calculator"],
  colortools: ["color tools", "color picker", "palette"],
  texttools: ["text tools", "text utilities", "character count"],
  feedback: ["feedback", "report", "suggestions", "要望", "意見"],
  support: ["support", "donate", "donation", "sponsor", "tip", "応援", "寄付"],
  hubcalc: ["calc hub", "計算の棚", "入口", "計算機まとめ"],
  hubgame: ["ゲームの棚", "入口", "ゲームまとめ", "マインスイーパ", "スネーク", "2048", "神経衰弱", "ブロック崩し", "オセロ", "サイモン", "ライツアウト", "マスターマインド", "ハングマン", "ワードル風", "数独", "ノノグラム", "ハノイの塔", "五目並べ", "四目並べ", "フラッピー風", "ポン", "もぐらたたき", "スロット", "ブラックジャック", "ハイ＆ロー", "15パズル", "フラッドフィル", "ペグソリティア", "色合わせ", "反射神経テスト", "的当て", "タワースタック", "まちがい探し", "数字記憶", "グリッド記憶", "三目並べ", "ドット＆ボックス", "ウォー", "バカラ", "ルーレット", "ヨットダイス", "シューティング", "ストループテスト", "倉庫番", "大鍋チャーハン"],
  hublife: ["くらしの棚", "入口", "生活まとめ", "タスクリスト", "天気", "習慣トラッカー", "読書記録", "出産予定日計算", "ペット年齢換算", "和暦変換", "料理の換算", "サイズ換算（靴）", "燃費計算", "連絡先"],
  hubtext: ["テキストの棚", "入口", "文章まとめ", "メモ帳", "マークダウン", "テキストツール", "テキスト比較", "単語頻度", "正規表現テスター", "URLエンコード", "HTMLエンティティ", "CSV⇔JSON変換", "全角・半角変換", "かな変換", "モールス信号", "ダミーテキスト"],
  hubdev: ["開発の棚", "入口", "開発まとめ", "コードエディタ", "JSON整形", "パスワード生成", "QRコード生成", "カラーツール", "ハッシュ生成", "UUID生成", "パスワード強度", "HTMLプレビュー", "グラデーション", "アスキーアート", "バーコード生成"],
  hublearn: ["まなびの棚", "入口", "学習まとめ", "フラッシュカード", "計算ドリル", "漢字読みクイズ", "英単語クイズ", "都道府県クイズ", "世界の首都クイズ", "元素周期表", "タイピングテスト"],
  keywallet: ["totp", "otp", "authenticator", "2fa", "セキュリティキー", "確認コード", "ワンタイムパスワード", "認証コード", "2段階認証"],
  hintseed: ["hints", "tips", "使い方の種", "小技", "ヒント"],
  docs3: ["invoice", "estimate", "見積書", "請求書", "納品書", "書類"],
  quizlab: ["quiz maker", "クイズ工房", "自作クイズ", "数列"],
  majority: ["vote", "poll", "多数決", "投票"],
  topicwatch: ["agenda timer", "議題", "ストップウォッチ", "会議"],
  deskbreak: ["break", "休憩", "デスク小休止", "ストレッチ"],
  sellassist: ["出品", "送料", "手取り", "フリマ", "メルカリ"],
  namebuilder: ["filename", "rename", "ファイル名", "連番"],
  mediaconvert: ["media converter", "convert", "ffmpeg", "変換", "メディア変換"],
  pdfworkbench: ["pdf", "pdf tools", "merge pdf", "split pdf", "PDF"],
  offlineai: ["offline ai", "llm", "webllm", "ai chat", "AI", "オフラインAI"],
  emulator: ["emulator", "nes", "retro game", "rom", "エミュレーター", "レトロゲーム", "ファミコン", "エミュ"],
  airdrop: ["airdrop", "p2p", "webrtc", "file transfer", "ファイル転送", "エアドロ", "エアドロップ", "エアードロップ"],
  aiconcierge: ["ai concierge", "concierge", "assistant", "コンシェルジュ", "アシスタント"],
  routines: ["routine", "automation", "ルーチン", "自動化", "じどうか"],
  remote: ["remote", "vnc", "ssh", "remote desktop", "リモート"],
  rss: ["rss", "feed", "news reader", "RSS", "フィード"],
  whiteboard: ["whiteboard", "board", "ホワイトボード"],
  slides: ["slides", "presentation", "markdown slides", "スライド", "プレゼン"],
  party: ["party", "party games", "word wolf", "パーティ", "ワードウルフ"],
  videoeditor: ["video editor", "video", "動画編集", "カット編集"],
  voicechanger: ["voice changer", "voice", "ボイスチェンジャー", "効果音", "ポン出し"],
  webclipper: ["web clipper", "archive", "魚拓", "クリッパー"],
  ebook: ["ebook", "epub", "cbz", "電子書籍", "漫画"],
  model3d: ["3d", "model", "glb", "gltf", "3Dモデル"],
  gadget: ["gadget", "serial", "bluetooth", "arduino", "センサー"],
  appstudio: ["app studio", "mini app", "ミニアプリ", "工房"],
  about: ["about", "about web os", "system info"],
  loan: ["loan calculator", "loan", "mortgage calculator"],
  compound: ["compound interest", "compound interest calculator", "investment"],
  taxcalc: ["tax calculator", "income tax", "tax"],
  splitbill: ["split bill", "bill splitting", "warikan"],
  discount: ["discount calculator", "discount", "sale price"],
  savings: ["savings plan", "savings goal", "savings calculator"],
  hash: ["hash generator", "sha", "md5", "hash"],
  tdee: ["tdee", "calorie calculator", "daily calories"],
  weightlog: ["weight log", "weight tracker", "body weight"],
  waterlog: ["water tracker", "water intake", "hydration"],
  breathing: ["breathing exercise", "breathing", "relaxation"],
  booklog: ["reading log", "book log", "books tracker"],
  wareki: ["wareki", "japanese era", "era converter"],
  periodictable: ["periodic table", "elements", "chemistry table"],
  typingtest: ["typing test", "typing speed", "wpm"],
  piano: ["piano", "keyboard piano", "virtual piano"],
  drumpad: ["drum pad", "drums", "beat pad"],
  tuner: ["tuner", "instrument tuner", "guitar tuner"],
  ambient: ["ambient sounds", "ambient", "nature sounds"],
  imgfilter: ["image filter", "photo filter", "filters"],
  imgresize: ["image resize", "resize image", "image resizer"],
  imgconvert: ["image converter", "image format converter", "png to jpg"],
  pixelart: ["pixel art", "dot art", "pixel editor"],
  collage: ["collage", "photo collage", "collage maker"],
  gomoku: ["gomoku", "five in a row", "renju"],
  blackjack: ["blackjack", "21 card game"],
  omikuji: ["omikuji", "fortune slip", "japanese fortune"],
  scoreboard: ["scoreboard", "score board", "score counter"],
  voicerec: ["voice recorder", "voice memo recorder", "audio recorder", "録音", "ボイレコ"],
  tts: ["text to speech", "tts", "read aloud", "読み上げ"],
  emoji: ["emoji picker", "emoji", "emoticons", "絵文字"],
  users: ["users", "user accounts", "accounts"],
  sysmonitor: ["system monitor", "performance monitor", "system stats"],
  storageinfo: ["storage", "storage info", "disk usage"],
  deviceinfo: ["device info", "device information", "hardware info"],
  battery: ["battery", "battery info", "battery level"],
  network: ["network info", "network", "ip info"],
  vfiles: ["virtual files", "vfiles"],
  trash: ["trash", "recycle bin", "deleted files"],
  ziptool: ["zip", "zip tool", "archive", "unzip"],
  clipboardhist: ["clipboard history", "clipboard"],
  notifcenter: ["notification center", "notifications"],
  recentapps: ["recent apps", "recently used"],
  quicksettings: ["quick settings", "quick toggles"],
  wallpapers: ["wallpapers", "wallpaper studio", "backgrounds"],
  backup: ["backup", "backup and restore", "restore"],
  permissions: ["permissions", "permission manager", "privacy"],
  sensors: ["sensors", "location", "gps info"],
  avcheck: ["camera mic check", "webcam test", "microphone test"],
  vault: ["password vault", "vault", "password safe"],
  pdfview: ["pdf viewer", "pdf", "pdf reader"],
  imgview: ["image viewer", "photo viewer"],
  videoplayer: ["video player", "movie player"],
  audioplayer: ["audio player", "music file player"],
  qrscan: ["qr reader", "qr scanner", "scan qr"],
  screenrec: ["screen recorder", "screen recording"],
  stickynotes: ["sticky notes", "sticky memo", "post-it"],
  eyedropper: ["eyedropper", "color picker tool"],
  speechmemo: ["speech memo", "voice input memo", "dictation"],
  sokoban: ["sokoban", "warehouse puzzle"],
  shoppinglist: ["shopping list", "grocery list"],
  scratch: ["scratch", "block programming"],
  oonabe: ["oonabe", "fried rice game"],
  ochako: ["ochako", "ochako ai", "ai chat"],
  translate: ["translate", "translator", "translation"],
  youtubemusic: ["youtube music", "music videos"],
  twitch: ["twitch", "streams"],
  mercari: ["mercari", "flea market"],
  spotify: ["spotify", "music streaming"],
  googlemaps: ["google maps", "maps", "directions"],
  gmail: ["gmail", "google mail", "メール", "めーる", "ジーメール"],
  googledrive: ["google drive", "drive", "cloud storage"],
  wikipedia: ["wikipedia", "encyclopedia"],
  github: ["github", "git", "repositories"],
  amazon: ["amazon", "shopping"],
  niconico: ["niconico", "nico nico douga"],
  pixiv: ["pixiv", "illustrations"],
  note: ["note", "note.com", "articles"],
  yahoo: ["yahoo", "yahoo japan", "news"],
  reddit: ["reddit", "forums"],
  bluesky: ["bluesky", "bsky"],
  poki: ["poki", "ポキ", "free games", "browser games", "ブラウザゲーム", "無料ゲーム"],
  webproxy: ["webproxy", "プロキシ", "proxy", "うぇぶぷろきし", "ぷろきし", "ブロック回避", "サイト回避", "経由"],
  uwakijinmon: ["浮気", "尋問", "uwaki", "jinmon", "yoshitake"],
  beatmaker: ["beat maker", "beatmaker", "drum machine"],
  whitegen: ["white noise", "noise generator", "white noise generator"],
  slideshow: ["slideshow", "photo slideshow"],
  photoframe: ["photo frame", "digital photo frame"],
  mirror: ["mirror", "webcam mirror"],
  nightlight: ["night light", "nightlight"],
  flashlight: ["flashlight", "torch"],
  magnifier: ["magnifier", "magnifying glass", "zoom camera"],
  teleprompter: ["teleprompter", "prompter"],
  stretch: ["stretch", "stretching", "flexibility"],
  workoutlog: ["workout log", "training log", "gym log"],
  sleeplog: ["sleep log", "sleep tracker", "sleep diary"],
  calog: ["calorie log", "calorie tracker", "food log"],
  decibel: ["decibel meter", "sound level", "db meter"],
  level: ["level", "bubble level", "spirit level"],
  compass: ["compass", "direction"],
  ruler: ["ruler", "screen ruler", "on-screen ruler"],
  fishing: ["fishing", "fishing game"],
  farming: ["farming clicker", "farm clicker"],
  tetris: ["tetris", "block puzzle game", "tetris clone"],
  sevens: ["sevens card game", "shichi narabe"],
  chess: ["chess", "chess game"],
  aquarium: ["aquarium", "fish tank"],
  fireworks: ["fireworks", "fireworks simulator"],
  fortune: ["fortune", "daily fortune", "horoscope today"],
  janken: ["janken", "rock paper scissors"],
  diary: ["diary", "journal"],
  emergency: ["emergency memo", "disaster preparedness", "emergency kit"],
  trashday: ["trash day", "garbage day calendar", "rubbish calendar"],
  salary: ["salary calculator", "hourly wage", "pay calculator"],
  vocab: ["vocabulary", "english vocabulary", "wordbook", "flashcards vocabulary"],
  packlist: ["packing list", "packlist", "travel checklist", "packing checklist"],
  kanban: ["kanban", "kanban board", "task board", "project board"],
  mealplan: ["meal plan", "mealplan", "weekly menu planner", "menu planner"],
  mindmap: ["mind map", "mindmap", "idea map", "brainstorm map"],
  moonphase: ["moon phase", "moon age", "lunar calendar", "full moon calendar"],
  poilog: ["points log", "point site earnings", "poikatsu", "points tracker earnings"],
  furusato: ["hometown tax", "furusato nozei", "donation tax simulator", "furusato calculator"],
  gamebox: ["かんかくストップウォッチ", "sense stopwatch", "かんかく", "感覚", "そっくりグリッド", "spot the difference", "そっくり", "間違い探し", "探知機ごっこ", "sonar", "探知機", "宝探し", "シュート読み合い", "penalty kick", "pk", "シュート", "読み合い", "ダーツ得点板", "darts", "ダーツ", "501", "数字おぼえ", "pi digits", "円周率", "平方数", "フィボナッチ", "暗記", "サイモン", "simon", "simon game", "memory sequence", "ライツアウト", "lights out", "lights out puzzle", "マスターマインド", "mastermind", "code breaker game", "ハングマン", "hangman", "word guessing game", "ワードル風", "wordle", "word guessing", "wordle clone", "ノノグラム", "nonogram", "picross", "picture logic", "ハノイの塔", "tower of hanoi", "hanoi", "hanoi puzzle", "四目並べ", "connect four", "connect 4", "four in a row", "フラッピー風", "flappy", "flappy bird clone", "ポン", "pong", "pong game", "もぐらたたき", "whack a mole", "mole game", "スロット", "slots", "slot machine", "ハイ＆ロー", "high and low", "high low card game", "15パズル", "slide puzzle", "15 puzzle", "sliding puzzle", "フラッドフィル", "flood fill", "flood it", "color flood", "ペグソリティア", "peg solitaire", "solitaire puzzle", "色合わせ", "color match", "color matching game", "反射神経テスト", "reaction test", "reaction time", "reflex test", "的当て", "aim trainer", "aim test", "target practice", "タワースタック", "stacker", "tower stacker", "block stack", "まちがい探し", "odd one out", "find the odd one", "数字記憶", "number memory", "number memory test", "グリッド記憶", "grid memory", "memory grid", "三目並べ", "tic tac toe", "noughts and crosses", "ドット＆ボックス", "dots and boxes", "dots boxes game", "ウォー", "war card game", "war", "バカラ", "baccarat", "baccarat game", "ルーレット", "roulette", "roulette game", "ヨットダイス", "yacht dice", "yahtzee", "yacht", "シューティング", "shooter", "shooting game", "space shooter", "ストループテスト", "stroop test", "stroop", "color word test", "ランナー", "runner", "endless runner", "迷路", "maze", "labyrinth", "すごろく", "sugoroku", "board game dice", "チェッカー", "checkers", "draughts", "マンカラ", "mancala", "mancala game", "ドミノシミュレータ", "domino simulator", "dominoes", "部屋レイアウト", "room decoration", "room layout", "interior design", "万華鏡", "kaleidoscope", "kaleidoscope drawing", "数字タップ", "tap numbers", "number tap game", "計算ダッシュ", "math dash", "math game", "calculation dash", "しりとり", "word chain", "shiritori", "クイズバトル", "quiz battle", "quiz game battle", "ボール反射パズル", "ball bounce", "ball bounce puzzle", "漢字探し", "kanji search", "find the kanji", "カラーキャッチ", "color catch", "color catching game", "ワードサーチ", "word search", "word find puzzle", "ミニクロスワード", "mini crossword", "crossword", "アナグラム", "anagram", "anagram solver game", "数当て", "number guessing", "guess the number", "コードブレイカー", "code breaker", "mastermind numbers", "numcode", "リズムゲーム", "rhythm game", "music rhythm", "ピアノタイル", "piano tiles", "piano tiles game", "フルーツキャッチ", "fruit catch", "fruit catching game", "風船割り", "balloon pop", "balloon game", "虫タップ", "bug tap", "bug game", "アーチェリー", "archery", "archery game", "ボウリング", "bowling", "bowling game", "パットゴルフ", "putt golf", "mini golf", "putting", "レーシング", "racing", "racing game", "car racing", "ディフェンス", "tower defense", "defense game", "お店タイクーン", "shop tycoon", "tycoon", "store tycoon", "クリッカー", "idle clicker", "clicker game", "incremental", "ペット育成", "pet game", "virtual pet", "pet raising"],
  craftcalc: ["毛糸の必要量", "yarn", "knit", "毛糸", "編み物", "布の用尺", "fabric", "布", "用尺", "裁縫", "編み目ゲージ換算", "gauge", "ゲージ", "編み目", "レジン液量", "resin", "レジン", "ハンドメイド", "キャンドルの蝋と香料", "candle", "キャンドル", "蝋", "石けんの苛性ソーダ量", "soap", "石けん", "苛性ソーダ", "naoh", "ビーズ個数見積もり", "beads", "ビーズ", "紙と封筒の寸法帖", "paper size", "紙", "封筒", "寸法", "定規", "編み物カウンター", "knitting counter", "row counter", "stitch counter", "knitting tracker"],
  mathtools: ["進数変換", "base converter", "number base", "binary converter", "hex converter", "ローマ数字変換", "roman numerals", "roman numeral converter", "roman numbers", "分数計算", "fraction calculator", "fractions", "二次方程式", "quadratic equation", "equation solver", "quadratic", "素数チェッカー", "prime numbers", "prime checker", "primes", "prime", "公約数・公倍数", "gcd", "lcm", "greatest common divisor", "least common multiple", "比率ソルバー", "ratio solver", "proportion", "ratio", "パーセント計算", "percent calculator", "percentage", "percent", "discount calculator", "tax calculator", "行列計算", "matrix calculator", "matrix", "linear algebra", "ベクトル計算", "vector calculator", "vector", "統計計算", "statistics calculator", "statistics", "stats", "確率・組合せ計算", "probability calculator", "probability", "combinations", "三角形ソルバー", "triangle solver", "triangle calculator", "円・扇形計算", "circle calculator", "circle and sector", "図形の面積・体積", "geometry calculator", "area and volume", "shapes calculator", "GPA計算", "gpa calculator", "gpa", "偏差値計算", "hensachi", "deviation value", "standard score", "対数計算", "logarithm calculator", "log calculator", "数列計算", "sequence calculator", "number sequence", "ポイント還元計算", "point calculator", "cashback calculator", "reward points", "密度計算", "density calculator", "density", "タイムラプス計算", "timelapse calculator", "time lapse", "interval calculator", "timelapse planner"],
  convbox: ["角度変換", "angle converter", "angle conversion", "degrees radians", "圧力変換", "pressure converter", "pressure conversion", "エネルギー変換", "energy converter", "energy conversion", "料理の換算", "cooking converter", "recipe converter", "cooking units", "サイズ換算（靴）", "shoe size", "shoe size converter", "sizes", "ペット年齢換算", "pet age", "dog age", "cat age", "タイムゾーン変換", "timezone converter", "time zone", "tz converter"],
  learnbox: ["計算ドリル", "math drill", "arithmetic practice", "math practice", "漢字読みクイズ", "kanji quiz", "kanji reading", "kanji", "英単語クイズ", "english quiz", "english words quiz", "vocabulary quiz", "都道府県クイズ", "prefecture quiz", "japan prefectures quiz", "世界の首都クイズ", "capital quiz", "world capitals", "capitals quiz", "四字熟語クイズ", "yojijukugo", "four character idioms quiz", "慣用句クイズ", "idiom quiz", "japanese idioms", "ことわざクイズ", "proverb quiz", "kotowaza", "japanese proverbs", "歴史クイズ", "history quiz", "history trivia", "国旗クイズ", "flag quiz", "country flags quiz", "理科クイズ", "science quiz", "science trivia", "文章題クイズ", "word problems", "math word problems quiz", "英熟語クイズ", "phrasal verbs", "phrasal verb quiz", "単語帳", "vocabulary book", "word book", "vocab log", "そろばん練習", "soroban", "abacus practice", "時計の読み方", "clock reading", "telling time", "learn the clock", "お金の数え方", "money counting", "counting money quiz", "coins quiz", "交通標識クイズ", "traffic signs quiz", "road signs quiz", "音楽理論クイズ", "music theory", "music theory quiz", "化学式クイズ", "chemistry quiz", "chemical formulas quiz", "宇宙クイズ", "space quiz", "astronomy quiz", "美術クイズ", "art quiz", "art history quiz", "スポーツクイズ", "sports quiz", "sports trivia", "IT用語クイズ", "it quiz", "it terms quiz", "computer quiz", "防災クイズ", "safety quiz", "disaster preparedness quiz", "速読トレーナー", "speed reading", "speedread", "rsvp reader", "fast reading trainer", "プレゼン練習タイマー", "presentation rehearsal", "rehearsal timer", "presentation practice", "slide timer"],
  fortunebox: ["タロット", "tarot", "tarot cards", "tarot reading", "性格診断", "personality test", "personality quiz", "相性診断", "compatibility", "compatibility test", "love compatibility", "ラッキーカラー", "lucky color", "lucky colour", "動物占い風", "animal fortune", "animal horoscope", "夢占い辞典", "dream dictionary", "dream interpretation", "dream fortune", "血液型占い", "blood type fortune", "blood type horoscope", "星座占い", "zodiac", "zodiac horoscope", "star sign", "マジック8ボール", "magic 8 ball", "magic eight ball", "8 ball"],
  funbox: ["ビンゴ", "bingo", "bingo card", "bingo game", "チーム分け", "team splitter", "team maker", "random teams", "くじ引き", "lottery draw", "kuji", "raffle", "あみだくじ", "amida", "ghost leg", "ladder lottery", "コイントス", "coin flip", "coin toss", "heads or tails", "乱数生成", "random number", "random number generator", "rng", "ニックネーム生成", "nickname generator", "nickname maker", "言い訳ジェネレータ", "excuse generator", "excuses", "今日の質問", "daily question", "question of the day", "究極の選択", "would you rather", "either or", "トリビアクイズ", "trivia", "trivia quiz", "席替えメーカー", "seating", "seat chart", "classroom seats", "shuffle seats", "スコアキーパー", "score keeper", "scorekeeper", "score tracker", "game score", "信号フラッシュ", "signal flash", "morse flash", "flash signal"],
  healthbox: ["体脂肪率計算", "body fat", "body fat percentage", "body fat calculator", "ランペース計算", "running pace", "pace calculator", "run pace", "血圧記録", "blood pressure", "blood pressure log", "bp log", "睡眠サイクル計算", "sleep calculator", "sleep cycles", "sleep cycle calculator", "インターバルタイマー", "interval timer", "workout timer", "tabata", "バイオリズム", "biorhythm", "スクリーンタイム記録", "screen time", "screen time log", "usage tracker", "phone usage", "育児記録", "baby log", "baby tracker", "feeding log", "diaper log", "infant care", "カフェイン記録", "caffeine log", "caffeine tracker", "caffeine intake", "coffee log", "禁煙カウンター", "quit smoking", "smoking cessation", "quit smoking counter", "no smoking tracker", "お酒・飲酒記録", "alcohol log", "drinking log", "blood alcohol estimate", "sober up time", "プランクタイマー", "plank timer", "plank", "ランニング記録", "running log", "run log", "running tracker", "サイクリング記録", "cycling log", "bike log", "cycling tracker", "気分記録", "mood log", "mood tracker", "mood diary", "体調メモ", "symptom memo", "symptom tracker", "health memo", "通院記録", "hospital log", "clinic visits", "medical visits", "視力チェック", "vision test", "eye test", "visual acuity", "聴力チェック", "hearing test", "hearing check", "audiometry", "体温記録", "body temperature", "temperature log", "fever log", "心拍メモ", "heart rate", "pulse log", "heart rate memo", "歩数記録", "steps log", "step counter log", "walking log", "ヨガガイド", "yoga", "yoga guide", "yoga poses", "バランスチェック", "balance check", "balance test", "one leg stand", "スクワットカウンター", "squat counter", "squats"],
  lifebox: ["出産予定日計算", "due date", "pregnancy due date", "due date calculator", "燃費計算", "fuel economy", "fuel calculator", "gas mileage", "mpg", "献立プランナー", "menu planner", "meal planner", "dinner planner", "買い物計算機", "shopping calculator", "grocery calculator", "クーポン管理", "coupons", "coupon manager", "coupon wallet", "ポイントカード管理", "point cards", "loyalty cards", "points manager", "ペット記録", "pet log", "pet diary", "pet tracker", "視聴記録", "watch log", "viewing log", "movie log", "贈り物記録", "gift log", "gift tracker", "presents log", "旅行記録", "travel log", "trip log", "travel diary", "持ち物リスト", "packing list", "checklist", "packing", "travel checklist", "引っ越しチェック", "moving checklist", "moving planner", "relocation checklist", "車両記録", "car log", "car maintenance log", "vehicle log", "記念日カウント", "anniversary counter", "memory day", "days counter", "掃除ローテーション", "cleaning rotation", "cleaning schedule", "chore rotation", "洗濯メモ", "laundry memo", "laundry log", "家庭の連絡メモ", "family memo", "household notes", "family board", "植物ケア", "plant care", "plants", "watering", "garden", "保証書管理", "warranty log", "warranty tracker", "warranty expiry", "guarantee", "備蓄管理", "stockpile", "stock manager", "pantry stock", "inventory", "emergency supplies", "food stock", "意思決定マトリクス", "decision matrix", "decision", "weighted scoring", "decision maker", "家事ローテーション", "cleanrota", "housework schedule", "chore chart", "SWOT分析ボード", "swot", "swot analysis", "strengths weaknesses opportunities threats", "年表メーカー", "timeline", "timeline maker", "chronology", "history timeline", "潮汐カレンダー", "tide chart", "tide calendar", "high tide low tide", "tide times", "日の出・日の入り計算", "sunrise sunset", "sun calculator", "day length", "solar noon", "CO2排出量計算", "carbon footprint", "co2 calculator", "co2 emissions", "carbon emissions tracker", "会議コスト計算", "meeting cost", "meeting cost calculator", "meeting timer cost", "labor cost timer", "家庭菜園プランナー", "garden planner", "vegetable garden", "planting calendar", "harvest planner", "靴のお手入れ記録", "shoe care log", "shoe care tracker", "shoe maintenance", "shoe polish log", "年賀状・手紙管理", "new year card manager", "greeting card tracker", "nengajo", "card sending list", "コーデ記録", "outfit log", "outfit tracker", "daily outfit diary", "fashion log", "図書館貸出メモ", "library loan tracker", "library due date", "borrowed books log", "library loan", "手紙・荷物の追跡メモ", "parcel tracker", "package tracking memo", "delivery tracker", "tracking number log", "電気代計算", "electricity cost", "electric bill calculator", "ギフトカード残高管理", "貸し借りメモ", "保険ポリシー管理"],
  moneybox: ["封筒予算", "envelopes", "envelope budget", "budget envelopes", "monthly budget", "割り勘精算", "split settlement", "split bill", "settle up", "shared expenses", "who owes who", "借入返済プランナー", "debt payoff", "debt repayment planner", "loan payoff", "avalanche snowball debt", "光熱費記録", "utility bill", "utility bills log", "electricity gas water bill", "utility cost tracker", "ガチャ記録", "gacha log", "gacha spending tracker", "pity counter", "gacha pulls log", "積立投資の取り崩し計算", "drawdown calculator", "portfolio drawdown", "retirement drawdown simulator", "decumulation calculator", "チップ計算", "tip calculator", "tip", "単価くらべ", "unit price", "price comparison", "unit cost", "price per gram", "単価比較", "unit price comparison", "grocery price"],
  devbox: ["UUID生成", "uuid", "uuid generator", "guid", "パスワード強度", "password strength", "password checker", "password meter", "HTMLプレビュー", "html preview", "html viewer", "html tester", "グラデーション", "gradient", "css gradient", "gradient generator", "アスキーアート", "ascii art", "ascii", "text art", "バーコード生成", "barcode", "barcode generator", "暗号ツール", "cipher", "encryption", "caesar cipher", "Base64変換", "base64", "base64 converter", "base64 encode", "JWTデコーダ", "jwt decoder", "jwt", "json web token", "Unix時間変換", "unix time", "epoch converter", "unix timestamp", "Cronチェッカー", "cron", "cron checker", "crontab", "パレット生成", "color palette", "palette generator", "CSS単位変換", "css units", "css unit converter", "px to rem", "パスフレーズ生成", "passphrase", "passphrase generator", "アスペクト比計算", "aspect ratio", "aspect ratio calculator", "PPI・解像度計算", "ppi calculator", "resolution calculator", "ppi", "ビットレート計算", "bitrate calculator", "bitrate", "ダウンロード時間計算", "download time", "download time calculator", "サブネット計算機", "subnet calculator", "cidr", "subnet", "ip calculator", "network calculator", "サブネット計算", "cidr calculator"],
  textbox: ["単語頻度", "word frequency", "word count", "word counter", "URLエンコード", "url encode", "url decode", "url encoder", "percent encoding", "HTMLエンティティ", "html entities", "html escape", "entities", "CSV⇔JSON変換", "csv to json", "json to csv", "csv converter", "全角・半角変換", "zenkaku", "fullwidth", "halfwidth", "width converter", "かな変換", "kana converter", "hiragana", "katakana", "モールス信号", "morse code", "morse", "ダミーテキスト", "dummy text", "lorem ipsum", "placeholder text", "ファイル名リネーマー", "file rename", "bulk rename", "file name renamer", "batch rename", "行ツール", "line tools", "line sorter", "text lines", "CSVビューア", "csv viewer", "csv editor", "csv table"],
  timebox: ["タイマー", "カウントダウン", "countdown", "days until", "countdown timer", "年齢計算", "age calculator", "age", "how old", "日数計算", "date calculator", "days between dates", "date difference", "マルチタイマー", "multi timer", "multiple timers", "対戦タイマー", "chess clock", "timer", "作業ログ", "work log", "time tracking", "timer log", "発車ボード", "departures", "departure board", "train times", "bus times", "timetable", "タイムブロッキング", "time blocking", "timeblock", "timeboxing", "daily schedule blocks", "ラップタイマー", "lap timer", "stopwatch laps"],
  musicbox: ["音感トレーニング", "pitch training", "ear training", "perfect pitch", "コード演奏", "chord player", "chords", "chord progression", "サウンドボード", "sound board", "soundboard", "sound effects", "ボイスチェンジャー", "voice changer", "voice effects", "voice fx", "歌詞メモ", "lyrics note", "lyrics memo", "song lyrics", "カリンバ", "kalimba", "thumb piano", "ウクレレコード", "ukulele", "ukulele chords", "シンセパッド", "synth pad", "synthesizer", "synth", "BPMカウンター", "bpm counter", "bpm", "tap tempo"],
  imagebox: ["画像カラーピッカー", "image color picker", "color from image", "eyedropper image", "ドット絵カメラ", "pixel camera", "pixel cam", "retro camera", "画像スタンプ", "image stamp", "watermark", "text on image", "色混合", "color mixer", "color mixing", "mix colors"],

};

/** Localized app name for the current UI language (falls back to the
 *  registry's original title). Re-render via useLang() to pick up changes. */
export function appTitle(app: AppDef): string {
  if (app.id === "browser") return browserBrandName();
  if (app.id === "appstore") return storeBrandName();
  const lang = currentLang();
  if (app.id === "files") {
    // The file manager wears its OS's own name (2026-12-08):
    // Finder on macOS, エクスプローラー / File Explorer on Windows.
    const th = currentShellThemeId();
    if (th === "macos") return "Finder";
    if (th === "win10" || th === "win11") return lang === "ja" ? "エクスプローラー" : "File Explorer";
  }
  if (lang === "ja") return app.title;
  return REGISTRY_DICT[app.id]?.title[lang] ?? app.title;
}

/** Localized app name by id (for service defs and other id-keyed data). */
export function appTitleById(id: string, fallback: string): string {
  if (id === "browser") return browserBrandName();
  if (id === "appstore") return storeBrandName();
  const lang = currentLang();
  if (lang === "ja") return fallback;
  return REGISTRY_DICT[id]?.title[lang] ?? fallback;
}

/** Localized store description for the current UI language. */
export function appDescription(app: AppDef): string {
  const lang = currentLang();
  if (lang === "ja") return app.description;
  return REGISTRY_DICT[app.id]?.description[lang] ?? app.description;
}

/** Shared search predicate for the App Store / taskbar searches.
 *  Wave 10 A1: matching goes through the shared normaliser
 *  (lib/searchNormalize) so kana/katakana folding, full/half width
 *  and romaji readings behave the same everywhere. */
export function appMatchesQuery(app: AppDef, q: string): boolean {
  const needle = q.trim();
  if (!needle) return true;
  if (normalizedIncludes(app.title, needle)) return true;
  if (normalizedIncludes(appTitle(app), needle)) return true;
  if (normalizedIncludes(app.description, needle)) return true;
  if (normalizedIncludes(appDescription(app), needle)) return true;
  if (normalizedIncludes(app.id, needle)) return true;
  const aliases = SEARCH_ALIASES[app.id];
  return !!aliases && aliases.some((a) => normalizedIncludes(a, needle));
}
