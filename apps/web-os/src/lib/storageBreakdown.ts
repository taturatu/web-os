/**
 * Storage breakdown & selective clearing (2026-12-30, owner request).
 *
 * Backs the Settings > ストレージ "アプリ別・種類別の内訳" panel: lists every
 * storage area of this origin that the Web OS code can see —
 * IndexedDB databases, Cache Storage caches, localStorage (grouped per
 * app) and OPFS — maps each raw name to the app / feature that owns it
 * (from the code inventory below), and offers per-item and per-kind
 * deletion.
 *
 * Honesty rules (owner instruction):
 *  - The Storage API (navigator.storage.estimate) only returns ONE total
 *    for the origin; browsers expose no per-database / per-cache size.
 *    So sizes are shown only when actually measured: localStorage bytes
 *    are computed from the stored key+value strings, OPFS from the real
 *    file sizes, and IndexedDB / Cache Storage sizes only after the user
 *    presses "サイズを実測" (which reads the records — labelled 概算).
 *    Anything not measured says サイズ取得不可, never a guessed number.
 *  - Counts (records / entries / keys) come from the real APIs and are
 *    shown as 件数.
 *  - Protected data (entry gate token, user/password, vault, Pro/Rx
 *    tokens, OS settings / wallpaper, chunk keys…) is never deleted from
 *    here: protected items are listed with the reason and deletable=false,
 *    and the deletion functions refuse them even if called directly.
 */

import "./i18n/wave10";
import { APP_DATA_GROUPS } from "./appDataMap";
import { getActiveUserId, rawGetItem, rawKeys, rawRemoveItem } from "./users";

export type StorageKind = "indexeddb" | "cache" | "localstorage" | "opfs";

export interface StorageBreakdownItem {
  /** Unique id (`<kind>:<raw>`), used as React key / busy marker. */
  id: string;
  kind: StorageKind;
  /** Raw name: IndexedDB db name / Cache Storage cache name / localStorage
   *  group id / OPFS top-level entry name. */
  raw: string;
  /** Display label — a Japanese natural i18n key (or dynamic text). */
  label: string;
  /** Short description — a Japanese natural i18n key. */
  detail: string;
  /** Records / entries / keys. null = could not be measured. */
  count: number | null;
  /** Bytes, only when measured (see bytesSource); null = not measured. */
  bytes: number | null;
  bytesSource: "measured" | "estimated" | null;
  /** False for protected items. */
  deletable: boolean;
  /** Empty unless protected. */
  protectedReason: string;
  /** True when an on-demand size scan is available (IndexedDB / Cache). */
  canMeasure: boolean;
  /** localStorage: the raw storage keys this group owns (deletion target). */
  rawKeys?: string[];
}

export interface StorageBreakdown {
  items: StorageBreakdownItem[];
  /** indexedDB.databases() is available (Firefox lacks it). */
  dbListApi: boolean;
  cacheApi: boolean;
  opfsApi: boolean;
  /** Non-fatal problems met while listing (Japanese i18n keys). */
  notes: string[];
}

/* ------------------------------------------------------------------ */
/* protected data                                                     */
/* ------------------------------------------------------------------ */

/** Device-wide raw keys (never namespaced, never cleared here): the user
 *  registry (password / pattern / WebAuthn hashes), entry gate token,
 *  Pro / owner token, chunk decryption keys, vault meta, language/theme
 *  mirrors, OOBE / guest flags… Clearing any of these breaks login, the
 *  gate or app loading. */
const GLOBAL_PREFIX = "webos.sys.";

/** Shell / OS settings that must survive (theme, wallpaper, desks, mode…). */
const SHELL_SETTINGS_PREFIXES = [
  "webos.settings", // settings blob + snapshots
  "webos.desks.v1",
  "webos.pinnedApps.v1",
  "webos.customIcons.v1",
  "webos.modes.",
  "webos.startupApps.v1",
  "webos.power.v1",
  "webos.hotkeys.v1",
  "webos.openWith",
  "webos.desktopTiles",
  "webos.recents",
  "webos.desktop.",
  "webos.session.windows.v1",
  "webos.startprefs.v1",
  "webos.screenkbd.v1",
  "webos.kbdlearn.v1",
  "webos.themePresets.v1",
  "webos.wallpaper",
  "webos.phone.",
  "webos.cb.",
  "webos.viewMode",
  "webos.pathMode",
  "webos.mode.v1",
  "webos.shareRef.v1",
  "webos.shareReward.v1",
  "webos.speech.v1",
  "webos.lockpeek.v1",
];

const PROTECTED_GROUPS: Record<string, { label: string; detail: string; reason: string }> = {
  global: {
    label: "端末の基盤データ（ゲート・ユーザー・鍵・Pro）",
    detail:
      "入口ゲートの解除トークン、ユーザー登録とパスワード、Pro・所有者トークン、復号鍵、言語/テーマの控えなど（webos.sys.*）。",
    reason: "消すとログイン・入口ゲート解除・アプリの読み込みができなくなります。",
  },
  settings: {
    label: "OSの設定・壁紙",
    detail: "テーマ・壁紙・言語・表示などのOS設定。",
    reason: "消すとWeb OSの見た目や設定が初期化されます。",
  },
  vault: {
    label: "パスワード保管庫",
    detail: "保管庫（Vault）に保存したパスワードや秘密の値。",
    reason: "大事な秘密のデータなので、この画面からは消せません。",
  },
  lock: {
    label: "ロック・ロックアウト設定",
    detail: "自動ロック・ロック解除方法・連続失敗時のロックアウトの記録。",
    reason: "消すとロックの仕組みが壊れます。",
  },
  rx: {
    label: "Pro（Rx）関連",
    detail: "Pro機能のコード・視聴回数などの記録。",
    reason: "消すとPro機能の状態が分からなくなります。",
  },
  shell: {
    label: "シェル・デスクトップ設定",
    detail: "デスク・ピン留め・モード・ショートカットなど、OSの操作設定。",
    reason: "消すとデスクトップの配置や設定が初期化されます。",
  },
  otherUsers: {
    label: "他のユーザーのデータ",
    detail: "別のユーザーの localStorage データです。",
    reason: "別のユーザーのデータはこの画面からは消せません。",
  },
  legacy: {
    label: "旧形式のバックアップ",
    detail: "ユーザー機能導入前の旧形式のキーです（予備として残しています）。",
    reason: "移行前のデータの控えなので残しています。",
  },
};

function protectedUserGroupOf(key: string): string | null {
  if (key.startsWith("webos.settings")) return "settings";
  if (key.startsWith("webos.vault")) return "vault";
  if (key.startsWith("webos.auth.") || key === "webos.lockMethod") return "lock";
  if (key.startsWith("webos.rx.")) return "rx";
  if (SHELL_SETTINGS_PREFIXES.some((p) => key.startsWith(p))) return "shell";
  return null;
}

/* ------------------------------------------------------------------ */
/* localStorage → app groups                                          */
/* ------------------------------------------------------------------ */

/**
 * App titles keyed by the second segment of the `webos.<token>.*` key
 * prefix (generated from registry.ts + the lazy pack catalogues). Used
 * only to give localStorage groups a readable app name; tokens missing
 * here fall back to the raw token.
 */
const TOKEN_TITLES: Record<string, string> = {
  "about": "About Web OS",
  "achievements": "実績",
  "agecalc": "年齢計算",
  "aim": "的当て",
  "alcohollog": "お酒・飲酒記録",
  "amazon": "Amazon.co.jp",
  "ambient": "環境音",
  "amida": "あみだくじ",
  "animalfortune": "動物占い風",
  "appstore": "App Store",
  "appstudio": "ミニアプリ工房",
  "aquarium": "水槽",
  "asciiart": "アスキーアート",
  "audioplayer": "オーディオプレイヤー",
  "avcheck": "カメラ・マイクチェック",
  "babylog": "育児記録",
  "baccarat": "バカラ",
  "backup": "バックアップと復元",
  "balance": "バランスチェック",
  "barcode": "バーコード生成",
  "base64": "Base64変換",
  "baseconv": "進数変換",
  "battery": "バッテリー",
  "beatmaker": "ビートメーカー",
  "bingo": "ビンゴ",
  "biorhythm": "バイオリズム",
  "blackjack": "ブラックジャック",
  "bluesky": "Bluesky",
  "bmi": "BMI計算",
  "bodyfat": "体脂肪率計算",
  "bodytemp": "体温記録",
  "booklog": "読書記録",
  "borrowlog": "貸し借りメモ",
  "bplog": "血圧記録",
  "breakout": "ブロック崩し",
  "breathing": "呼吸エクササイズ",
  "browser": "Web Browser",
  "calculator": "電卓",
  "calendar": "カレンダー",
  "calog": "カロリー記録",
  "camera": "カメラ",
  "carbonfoot": "CO2排出量計算",
  "carlog": "車両記録",
  "chessclock": "対戦タイマー",
  "cipher": "暗号ツール",
  "cleaning": "掃除ローテーション",
  "cleanrota": "家事ローテーション",
  "clock": "時計・タイマー",
  "codeeditor": "コードエディタ",
  "coinflip": "コイントス",
  "collage": "コラージュ作成",
  "colormatch": "色合わせ",
  "colormix": "色混合",
  "colortools": "カラーツール",
  "compound": "複利計算",
  "connect4": "四目並べ",
  "contacts": "連絡先",
  "cooking": "料理の換算",
  "countdown": "カウントダウン",
  "coupon": "クーポン管理",
  "cronparse": "Cronチェッカー",
  "csvjson": "CSV⇔JSON変換",
  "csvview": "CSVビューア",
  "cyclelog": "サイクリング記録",
  "datecalc": "日数計算",
  "daycounter": "記念日カウンター",
  "debtrepay": "借入返済プランナー",
  "decision": "意思決定マトリクス",
  "decisionwheel": "ルーレット決定",
  "departures": "発車ボード",
  "deskbreak": "デスク小休止",
  "devconsole": "コンソール",
  "devstudio": "開発スタジオ",
  "diary": "日記",
  "dice": "サイコロ＆ルーレット",
  "diff": "テキスト比較",
  "discount": "割引計算",
  "docs3": "書類づくり",
  "dotsboxes": "ドット＆ボックス",
  "drawdown": "積立投資の取り崩し計算",
  "drumpad": "ドラムパッド",
  "duedate": "出産予定日計算",
  "dummytext": "ダミーテキスト",
  "ebook": "電子書籍リーダー",
  "electricity": "電気代計算",
  "emergency": "防災メモ",
  "emoji": "絵文字ピッカー",
  "emulator": "レトロゲーム",
  "envelopes": "封筒予算",
  "equation": "二次方程式",
  "expense": "家計簿",
  "explore": "使い方・ヒント",
  "farming": "農場クリック",
  "feedback": "フィードバック",
  "files": "ファイル",
  "fishing": "釣り",
  "flappy": "フラッピー風",
  "flashcards": "フラッシュカード",
  "flood": "フラッドフィル",
  "fraction": "分数計算",
  "fridge": "冷蔵庫・在庫メモ",
  "fuel": "燃費計算",
  "furusato": "ふるさと納税シミュレーター",
  "gachalog": "ガチャ記録",
  "gadget": "ガジェットモニター",
  "gardenplan": "家庭菜園プランナー",
  "gcdlcm": "公約数・公倍数",
  "giftlog": "贈り物記録",
  "github": "GitHub",
  "gomoku": "五目並べ",
  "gpa": "GPA計算",
  "gradient": "グラデーション",
  "gridmemory": "グリッド記憶",
  "hangman": "ハングマン",
  "hanoi": "ハノイの塔",
  "hash": "ハッシュ生成",
  "hearing": "聴力チェック",
  "heartrate": "心拍メモ",
  "highlow": "ハイ＆ロー",
  "hospitallog": "通院記録",
  "htmlentity": "HTMLエンティティ",
  "htmlpreview": "HTMLプレビュー",
  "hydration": "水分補給トラッカー",
  "idleclick": "クリッカー",
  "imagestamp": "画像スタンプ",
  "imgcolorpick": "画像カラーピッカー",
  "imgconvert": "画像形式変換",
  "imgfilter": "画像フィルター",
  "imgresize": "画像リサイズ",
  "imgview": "画像ビューア",
  "instagram": "Instagram",
  "insurancelog": "保険ポリシー管理",
  "janken": "じゃんけん",
  "jsonformatter": "JSON整形",
  "kalimba": "カリンバ",
  "kana": "かな変換",
  "kanban": "カンバンボード",
  "karaokelist": "カラオケ持ち歌帳",
  "knitcounter": "編み物カウンター",
  "kuji": "くじ引き",
  "libraryloan": "図書館貸出メモ",
  "lightsout": "ライツアウト",
  "linetools": "行ツール",
  "linux": "Linux",
  "loan": "ローン計算",
  "luckycolor": "ラッキーカラー",
  "lyricsnote": "歌詞メモ",
  "magic8": "マジック8ボール",
  "magnifier": "拡大鏡",
  "mahjongscore": "麻雀点数計算",
  "majority": "かんたん多数決",
  "markdown": "マークダウン",
  "mastermind": "マスターマインド",
  "mathdrill": "計算ドリル",
  "mealplan": "週間献立プランナー",
  "mediaconvert": "メディア変換スタジオ",
  "medlog": "服薬記録",
  "meetingcost": "会議コスト計算",
  "memory": "神経衰弱",
  "memoryday": "記念日カウント",
  "menu": "献立プランナー",
  "metronome": "メトロノーム",
  "mindmap": "マインドマップ",
  "minesweeper": "マインスイーパ",
  "mirror": "ミラー",
  "model3d": "3Dモデル遊び場",
  "mole": "もぐらたたき",
  "moodlog": "気分記録",
  "moonphase": "月齢カレンダー",
  "morse": "モールス信号",
  "moving": "引っ越しチェック",
  "multitimer": "マルチタイマー",
  "music": "音楽",
  "musicstudio": "音楽スタジオ",
  "nengajo": "年賀状・手紙管理",
  "network": "ネットワーク情報",
  "niconico": "ニコニコ動画",
  "nightlight": "ナイトライト",
  "nonogram": "ノノグラム",
  "nummemory": "数字記憶",
  "numrecall": "数字おぼえ",
  "ocha": "Muse",
  "ochako": "おちゃこAI",
  "oddone": "まちがい探し",
  "offlineai": "オフラインAI",
  "omikuji": "おみくじ",
  "oonabe": "大鍋チャーハン",
  "othello": "オセロ",
  "outfitlog": "コーデ記録",
  "pace": "ランペース計算",
  "packing": "持ち物リスト",
  "packlist": "持ち物リスト",
  "paint": "ペイント",
  "palette": "パレット生成",
  "paperbook": "紙と封筒の寸法帖",
  "parceltrack": "手紙・荷物の追跡メモ",
  "party": "パーティゲーム",
  "passwordgen": "パスワード生成",
  "pdfview": "PDFビューア",
  "pegsolitaire": "ペグソリティア",
  "percent": "パーセント計算",
  "periodictable": "元素周期表",
  "permissions": "権限マネージャ",
  "personality": "性格診断",
  "petage": "ペット年齢換算",
  "petgame": "ペット育成",
  "petlog": "ペット記録",
  "photoframe": "フォトフレーム",
  "photos": "フォト",
  "piano": "ピアノ",
  "pixelart": "ドット絵エディタ",
  "pixelcam": "ドット絵カメラ",
  "plank": "プランクタイマー",
  "plantcare": "植物ケア",
  "poilog": "ポイ活記録",
  "pointcards": "ポイントカード管理",
  "pomodoro": "ポモドーロ",
  "pong": "ポン",
  "postage": "郵便料金計算",
  "primes": "素数チェッカー",
  "pwcheck": "パスワード強度",
  "qrcode": "QRコード生成",
  "qrscan": "QRリーダー",
  "question": "今日の質問",
  "quicksettings": "クイック設定",
  "quitsmoke": "禁煙カウンター",
  "quizlab": "クイズ工房",
  "randomnum": "乱数生成",
  "ratio": "比率ソルバー",
  "reaction": "反射神経テスト",
  "recipebox": "レシピボックス",
  "regex": "正規表現テスター",
  "rehearsal": "プレゼン練習タイマー",
  "remote": "リモート接続",
  "renamefiles": "ファイル名リネーマー",
  "roman": "ローマ数字変換",
  "roomdeco": "部屋レイアウト",
  "roulette": "ルーレット",
  "routinememo": "家庭の連絡メモ",
  "routines": "ルーチン",
  "rss": "RSSリーダー",
  "ruler": "画面定規",
  "runlog": "ランニング記録",
  "savings": "貯金プラン",
  "savingsgoal": "目標貯金トラッカー",
  "scicalc": "関数電卓",
  "scoreboard": "スコアボード",
  "scorekeeper": "スコアキーパー",
  "scratch": "Scratch",
  "screenrec": "画面レコーダー",
  "screentime": "スクリーンタイム記録",
  "seating": "席替えメーカー",
  "sellassist": "出品アシスタント",
  "sensewatch": "かんかくストップウォッチ",
  "sensors": "センサーと位置情報",
  "settings": "設定",
  "shoecare": "靴のお手入れ記録",
  "shoesize": "サイズ換算（靴）",
  "shooter": "シューティング",
  "shoppingcalc": "買い物計算機",
  "shoppinglist": "買い物リスト",
  "signalflash": "信号フラッシュ",
  "simon": "サイモン",
  "sleepcalc": "睡眠サイクル計算",
  "sleeplog": "睡眠記録",
  "slidepuzzle": "15パズル",
  "slides": "スライド",
  "slideshow": "スライドショー",
  "slots": "スロット",
  "snake": "スネーク",
  "sokoban": "倉庫番",
  "soundboard": "サウンドボード",
  "speedread": "速読トレーナー",
  "splitbill": "割り勘計算",
  "splitsmart": "割り勘精算",
  "spotify": "Spotify",
  "squat": "スクワットカウンター",
  "stacker": "タワースタック",
  "statistics": "統計計算",
  "stepslog": "歩数記録",
  "stockpile": "備蓄管理",
  "storageinfo": "ストレージ",
  "stroop": "ストループテスト",
  "studylog": "学習記録",
  "subsc": "サブスク管理",
  "sudoku": "数独",
  "suncalc": "日の出・日の入り計算",
  "swot": "SWOT分析ボード",
  "symptom": "体調メモ",
  "synthpad": "シンセパッド",
  "sysmonitor": "システムモニタ",
  "taskmanager": "タスクマネージャ",
  "taxcalc": "税金計算",
  "tdee": "消費カロリー計算",
  "teamsplit": "チーム分け",
  "teleprompter": "プロンプター",
  "terminal": "ターミナル",
  "texttools": "テキストツール",
  "tictactoe": "三目並べ",
  "tidechart": "潮汐カレンダー",
  "tiktok": "TikTok",
  "timeblock": "タイムブロッキング",
  "timelapse": "タイムラプス計算",
  "timeline": "年表メーカー",
  "todo": "タスクリスト",
  "topicwatch": "議題ストップウォッチ",
  "tournament": "トーナメント表",
  "translate": "翻訳",
  "trash": "ゴミ箱",
  "trashday": "ゴミ出しカレンダー",
  "travelog": "旅行記録",
  "trivia": "トリビアクイズ",
  "tts": "テキスト読み上げ",
  "tuner": "チューナー",
  "twitch": "Twitch",
  "typingtest": "タイピングテスト",
  "tzconvert": "タイムゾーン変換",
  "ukulele": "ウクレレコード",
  "unitconverter": "単位変換",
  "unitprice": "単価くらべ",
  "urlcodec": "URLエンコード",
  "users": "ユーザー",
  "utilitybill": "光熱費記録",
  "uuid": "UUID生成",
  "vault": "パスワード金庫",
  "vfiles": "仮想ファイル",
  "videoeditor": "動画編集",
  "videoplayer": "動画プレイヤー",
  "vocab": "英単語帳",
  "voicefx": "ボイスチェンジャー",
  "voicerec": "ボイスレコーダ",
  "wallpapers": "壁紙スタジオ",
  "war": "ウォー",
  "wareki": "和暦変換",
  "warrantylog": "保証書管理",
  "watchlog": "視聴記録",
  "waterlog": "水分補給",
  "weather": "天気",
  "webclipper": "Web魚拓",
  "webproxy": "Webプロキシ",
  "weightlog": "体重記録",
  "whatsnew": "新機能紹介",
  "whiteboard": "ホワイトボード",
  "whitegen": "ノイズ生成",
  "wikipedia": "Wikipedia",
  "wordfreq": "単語頻度",
  "wordle": "ワードル風",
  "worklog": "作業ログ",
  "workoutlog": "筋トレ記録",
  "worldclock": "世界時計",
  "x": "X",
  "yacht": "ヨットダイス",
  "yahoo": "Yahoo! JAPAN",
  "youtube": "YouTube",
  "zenkaku": "全角・半角変換",
  "ziptool": "ZIPツール",
};

/** Token → title for tokens that do not match an app id directly. */
const TOKEN_TITLE_ALIASES: Record<string, string> = {
  "2048": "2048",
  notes: "メモ帳",
  clipboard: "クリップボード",
  clipboardHistory: "クリップボード",
  activity: "匿名の利用アクティビティ記録",
  ga: "匿名の利用アクティビティ記録",
  speech: "音声メモ・読み上げ",
  speechMemos: "音声メモ・読み上げ",
  speechAutoSave: "音声メモ・読み上げ",
  speechDraft: "音声メモ・読み上げ",
  speechLang: "音声メモ・読み上げ",
  // Shell keys (2026-12-30 QA): these showed up as 「対応するアプリ名が
  // 見つからない localStorage データです」 in the storage breakdown.
  desktopWidgets: "デスクトップ ウィジェット",
  widgetsWeather: "デスクトップ ウィジェット（天気）",
  installedApps: "インストール済みアプリ",
  installedVersions: "インストール済みアプリ（バージョン）",
  whatsnewAutoOpened: "新機能紹介の自動表示",
  lastLandedBuild: "起動したビルドの記録",
  restorepoints: "復元ポイント",
};

function titleForToken(token: string): string | null {
  return TOKEN_TITLES[token] ?? TOKEN_TITLE_ALIASES[token] ?? null;
}

function safeActiveUserId(): string {
  try {
    return getActiveUserId() || "";
  } catch {
    return "";
  }
}

function userKeyGroup(key: string): { id: string; label: string; detail: string } {
  for (const g of APP_DATA_GROUPS) {
    if (g.prefixes.some((p) => key.startsWith(p))) {
      return { id: `app:${g.id}`, label: g.label, detail: g.desc };
    }
  }
  const token = key.startsWith("webos.") ? key.slice(6).split(".")[0] : key.split(".")[0];
  const title = titleForToken(token);
  if (title) {
    return { id: `token:${token}`, label: title, detail: "localStorage に保存されたアプリのデータです。" };
  }
  return {
    id: `token:${token}`,
    label: `「webos.${token}」のデータ`,
    detail: "対応するアプリ名が見つからない localStorage データです。",
  };
}

interface LsAcc {
  id: string;
  label: string;
  detail: string;
  protectedReason: string;
  rawKeys: string[];
  bytes: number;
}

function collectLocalStorageItems(): StorageBreakdownItem[] {
  const accs = new Map<string, LsAcc>();
  let keys: string[] = [];
  try {
    keys = rawKeys();
  } catch {
    keys = [];
  }
  const uid = safeActiveUserId();
  const userPrefix = `u/${uid}/`;
  const add = (id: string, label: string, detail: string, reason: string, rawKey: string, bytes: number) => {
    let acc = accs.get(id);
    if (!acc) {
      acc = { id, label, detail, protectedReason: reason, rawKeys: [], bytes: 0 };
      accs.set(id, acc);
    }
    acc.rawKeys.push(rawKey);
    acc.bytes += bytes;
  };

  for (const rawKey of keys) {
    let value = "";
    try {
      value = rawGetItem(rawKey) ?? "";
    } catch {
      value = "";
    }
    const bytes = (rawKey.length + value.length) * 2;
    if (rawKey.startsWith(GLOBAL_PREFIX)) {
      const g = PROTECTED_GROUPS.global;
      add("prot:global", g.label, g.detail, g.reason, rawKey, bytes);
      continue;
    }
    if (rawKey.startsWith("u/")) {
      const rest = rawKey.slice(2);
      const slash = rest.indexOf("/");
      const ownerId = slash >= 0 ? rest.slice(0, slash) : "";
      const rel = slash >= 0 ? rest.slice(slash + 1) : rest;
      if (ownerId !== uid) {
        const g = PROTECTED_GROUPS.otherUsers;
        add("prot:otherUsers", g.label, g.detail, g.reason, rawKey, bytes);
        continue;
      }
      const protId = protectedUserGroupOf(rel);
      if (protId) {
        const g = PROTECTED_GROUPS[protId];
        add(`prot:${protId}`, g.label, g.detail, g.reason, rawKey, bytes);
        continue;
      }
      const grp = userKeyGroup(rel);
      add(grp.id, grp.label, grp.detail, "", rawKey, bytes);
      continue;
    }
    // Keys outside webos.sys.* / u/<id>/ are pre-multi-user leftovers
    // kept as a backup by lib/users (never touched here).
    const g = PROTECTED_GROUPS.legacy;
    add("prot:legacy", g.label, g.detail, g.reason, rawKey, bytes);
  }

  const items: StorageBreakdownItem[] = [];
  for (const acc of accs.values()) {
    const isProt = acc.protectedReason !== "";
    items.push({
      id: `localstorage:${acc.id}`,
      kind: "localstorage",
      raw: acc.id.replace(/^(prot:|app:|token:)/, ""),
      label: acc.label,
      detail: acc.detail,
      count: acc.rawKeys.length,
      bytes: acc.bytes,
      bytesSource: "measured",
      deletable: !isProt,
      protectedReason: acc.protectedReason,
      canMeasure: false,
      rawKeys: acc.rawKeys,
    });
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* IndexedDB                                                          */
/* ------------------------------------------------------------------ */

interface NameRule {
  test: (name: string) => boolean;
  label: string;
  detail: string;
  protectedReason?: string;
}

/** IndexedDB databases Web OS (and its bundled libraries) create. */
const IDB_RULES: NameRule[] = [
  {
    test: (n) => n.startsWith("webos-vfs-"),
    label: "仮想ファイル（ファイルマネージャー・ゴミ箱・ZIP・ブラウザの保存）",
    detail:
      "仮想ファイル・ゴミ箱・ファイルの履歴。ブラウザのダウンロード保存先にも使われます（ユーザーごとに1つ）。",
  },
  {
    test: (n) => n === "webllm/model",
    label: "オフラインAIのモデル",
    detail: "オフラインAIアプリがダウンロードしたモデル。消しても次回使うときに再ダウンロードできます。",
  },
  {
    test: (n) => n === "webos-tiktok-offline",
    label: "TikTokのオフライン保存動画",
    detail: "TikTokアプリでオフライン再生用に保存した動画。",
  },
  {
    test: (n) => n === "webos-ebook-library",
    label: "電子書籍リーダーの本",
    detail: "電子書籍リーダー（ebook）に取り込んだ本のデータ。",
  },
  {
    test: (n) => n.startsWith("webos-restorepoints-"),
    label: "復元ポイント",
    detail: "バックアップ・復元で作成した復元ポイント。",
  },
  {
    test: (n) => n === "webos-fs",
    label: "ファイルマネージャーの保存先の記憶",
    detail: "ローカルフォルダ（実フォルダ）の接続情報の記憶。消すと選び直しになります。",
  },
  {
    test: (n) => n === "webos-v86",
    label: "Linux・Android 環境のスナップショット",
    detail: "Linux / Android エミュレータの保存状態。",
  },
];

function ruleFor(rules: NameRule[], name: string, fallback: { label: string; detail: string }): NameRule {
  for (const r of rules) {
    if (r.test(name)) return r;
  }
  return { test: () => false, label: fallback.label, detail: fallback.detail };
}

function idbOpenForRead(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      resolve(db);
    };
    try {
      const req = indexedDB.open(name);
      req.onsuccess = () => {
        if (settled) {
          try {
            req.result.close();
          } catch {
            /* ignore */
          }
          return;
        }
        finish(req.result);
      };
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
      setTimeout(() => finish(null), 4000);
    } catch {
      finish(null);
    }
  });
}

function countDbRecords(db: IDBDatabase): Promise<number | null> {
  const stores = Array.from(db.objectStoreNames);
  return (async () => {
    let total = 0;
    for (const store of stores) {
      const c = await new Promise<number | null>((resolve) => {
        try {
          const tx = db.transaction(store, "readonly");
          const req = tx.objectStore(store).count();
          req.onsuccess = () => resolve(typeof req.result === "number" ? req.result : null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      if (c === null) return null;
      total += c;
    }
    return total;
  })();
}

async function listIdbNames(): Promise<{ names: string[]; api: boolean }> {
  if (typeof indexedDB === "undefined") return { names: [], api: false };
  const anyIdb = indexedDB as IDBFactory & {
    databases?: () => Promise<Array<{ name?: string; version?: number }>>;
  };
  if (typeof anyIdb.databases !== "function") return { names: [], api: false };
  try {
    const list = await anyIdb.databases();
    const names = list
      .map((d) => d.name)
      .filter((n): n is string => typeof n === "string" && n.length > 0);
    return { names, api: true };
  } catch {
    return { names: [], api: false };
  }
}

async function listIdbItems(notes: string[]): Promise<{ items: StorageBreakdownItem[]; api: boolean }> {
  const { names, api } = await listIdbNames();
  if (!api) {
    notes.push("このブラウザは IndexedDB の一覧取得（indexedDB.databases）に対応していないため、データベース名の内訳は表示できません。");
    return { items: [], api: false };
  }
  const items: StorageBreakdownItem[] = [];
  for (const name of names) {
    const rule = ruleFor(IDB_RULES, name, {
      label: "名前の分からないデータベース",
      detail: "対応するアプリ名が見つからない IndexedDB です。",
    });
    const db = await idbOpenForRead(name);
    let count: number | null = null;
    if (db) {
      count = await countDbRecords(db);
      try {
        db.close();
      } catch {
        /* ignore */
      }
    }
    items.push({
      id: `indexeddb:${name}`,
      kind: "indexeddb",
      raw: name,
      label: rule.label,
      detail: rule.detail,
      count,
      bytes: null,
      bytesSource: null,
      deletable: !rule.protectedReason,
      protectedReason: rule.protectedReason ?? "",
      canMeasure: true,
    });
  }
  return { items, api: true };
}

/** Approximate stored bytes of one IndexedDB record value: strings as
 *  UTF-16 (same accounting as localStorage), binary as byteLength, other
 *  values recursively. Used only for the on-demand 概算 measurement. */
function recordBytes(v: unknown, depth = 0): number {
  if (v == null) return 0;
  const t = typeof v;
  if (t === "string") return (v as string).length * 2;
  if (t === "number" || t === "bigint") return 8;
  if (t === "boolean") return 1;
  if (t === "object") {
    try {
      if (typeof Blob !== "undefined" && v instanceof Blob) return v.size;
      if (v instanceof ArrayBuffer) return v.byteLength;
      if (ArrayBuffer.isView(v)) return v.byteLength;
      if (depth > 6) return 0;
      if (Array.isArray(v)) {
        let sum = 0;
        for (const x of v) sum += recordBytes(x, depth + 1);
        return sum;
      }
      let sum = 0;
      for (const x of Object.values(v as Record<string, unknown>)) sum += recordBytes(x, depth + 1);
      return sum;
    } catch {
      return 0;
    }
  }
  return 0;
}

/** Scan one IndexedDB database's records to estimate its size (bytes). */
export async function measureIndexedDb(name: string): Promise<number | null> {
  const db = await idbOpenForRead(name);
  if (!db) return null;
  try {
    const stores = Array.from(db.objectStoreNames);
    let total = 0;
    let ok = true;
    for (const store of stores) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(store, "readonly");
          const req = tx.objectStore(store).openCursor();
          let n = 0;
          req.onsuccess = async () => {
            const cur = req.result;
            if (!cur) {
              resolve();
              return;
            }
            total += recordBytes(cur.value);
            n += 1;
            if (n % 200 === 0) await new Promise((r) => setTimeout(r, 0));
            try {
              cur.continue();
            } catch {
              resolve();
            }
          };
          req.onerror = () => {
            ok = false;
            resolve();
          };
        } catch {
          ok = false;
          resolve();
        }
      });
    }
    return ok ? total : null;
  } finally {
    try {
      db.close();
    } catch {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Cache Storage                                                      */
/* ------------------------------------------------------------------ */

const CACHE_RULES: NameRule[] = [
  {
    test: (n) => n === "webos-shell-v1",
    label: "Web OS 本体（オフライン用キャッシュ）",
    detail: "アプリのコード・画面などのオフライン用キャッシュ。消しても次回オンライン時に再取得されます。",
  },
  {
    test: (n) => n === "webos-media-v1",
    label: "メディアキャッシュ",
    detail: "共有メディアなどのキャッシュ（最大64MB）。",
  },
  {
    test: (n) => n === "webllm/model",
    label: "オフラインAIのモデル（キャッシュ）",
    detail: "オフラインAIのモデルファイル（再ダウンロード可能）。",
  },
  {
    test: (n) => n === "webos-keys-v1",
    label: "暗号化されたアプリの復号鍵",
    detail: "暗号化されたアプリを復号する鍵を保管するキャッシュ。",
    protectedReason: "消すと暗号化されたアプリが開けなくなります。",
  },
  {
    test: (n) => n === "webos-importmap-v1",
    label: "Service Worker の内部状態（import map）",
    detail: "Service Worker が使う import map の修復状態。",
    protectedReason: "消すとオフライン起動や更新のしくみが壊れることがあります。",
  },
];

async function listCacheItems(notes: string[]): Promise<{ items: StorageBreakdownItem[]; api: boolean }> {
  if (typeof caches === "undefined") {
    notes.push("このブラウザは Cache Storage に対応していません。");
    return { items: [], api: false };
  }
  let names: string[] = [];
  try {
    names = await caches.keys();
  } catch {
    notes.push("キャッシュの一覧を取得できませんでした。");
    return { items: [], api: false };
  }
  const items: StorageBreakdownItem[] = [];
  for (const name of names) {
    const rule = ruleFor(CACHE_RULES, name, {
      label: "その他のキャッシュ",
      detail: "名前の分からないキャッシュです（Web OS 以外の機能が作った可能性があります）。",
    });
    let count: number | null = null;
    try {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      count = keys.length;
    } catch {
      count = null;
    }
    items.push({
      id: `cache:${name}`,
      kind: "cache",
      raw: name,
      label: rule.label,
      detail: rule.detail,
      count,
      bytes: null,
      bytesSource: null,
      deletable: !rule.protectedReason,
      protectedReason: rule.protectedReason ?? "",
      canMeasure: true,
    });
  }
  return { items, api: true };
}

/** Read every cached response to estimate a cache's size (bytes). */
export async function measureCache(name: string): Promise<number | null> {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(name);
    const keys = await cache.keys();
    let total = 0;
    for (let i = 0; i < keys.length; i += 1) {
      try {
        const res = await cache.match(keys[i]);
        if (res) total += (await res.arrayBuffer()).byteLength;
      } catch {
        /* one unreadable entry does not abort the scan */
      }
      if (i % 50 === 49) await new Promise((r) => setTimeout(r, 0));
    }
    return total;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* OPFS                                                               */
/* ------------------------------------------------------------------ */

function opfsDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const s = typeof navigator !== "undefined" ? navigator.storage : undefined;
    const anyS = s as (StorageManager & { getDirectory?: () => Promise<FileSystemDirectoryHandle> }) | undefined;
    if (!anyS || typeof anyS.getDirectory !== "function") return Promise.resolve(null);
    return anyS.getDirectory().catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

async function measureOpfsDir(dir: FileSystemDirectoryHandle): Promise<{ bytes: number; files: number }> {
  let bytes = 0;
  let files = 0;
  try {
    for await (const [, child] of dir.entries()) {
      if (child.kind === "file") {
        try {
          const f = await (child as FileSystemFileHandle).getFile();
          bytes += f.size;
          files += 1;
        } catch {
          /* ignore */
        }
      } else if (child.kind === "directory") {
        const sub = await measureOpfsDir(child as FileSystemDirectoryHandle);
        bytes += sub.bytes;
        files += sub.files;
      }
    }
  } catch {
    /* ignore */
  }
  return { bytes, files };
}

async function listOpfsItems(): Promise<{ items: StorageBreakdownItem[]; api: boolean }> {
  const root = await opfsDirectory();
  if (!root) return { items: [], api: false };
  const items: StorageBreakdownItem[] = [];
  try {
    for await (const [name, child] of root.entries()) {
      let bytes: number | null = null;
      let files: number | null = null;
      if (child.kind === "file") {
        try {
          const f = await (child as FileSystemFileHandle).getFile();
          bytes = f.size;
          files = 1;
        } catch {
          bytes = null;
          files = null;
        }
      } else if (child.kind === "directory") {
        const m = await measureOpfsDir(child as FileSystemDirectoryHandle);
        bytes = m.bytes;
        files = m.files;
      }
      items.push({
        id: `opfs:${name}`,
        kind: "opfs",
        raw: name,
        label: "OPFS のファイル",
        detail: "OPFS（Origin Private File System）に保存されたファイル。",
        count: files,
        bytes,
        bytesSource: bytes === null ? null : "measured",
        deletable: true,
        protectedReason: "",
        canMeasure: false,
      });
    }
  } catch {
    /* ignore */
  }
  return { items, api: true };
}

/* ------------------------------------------------------------------ */
/* collect / measure / delete                                         */
/* ------------------------------------------------------------------ */

export async function collectStorageBreakdown(): Promise<StorageBreakdown> {
  const notes: string[] = [];
  const items: StorageBreakdownItem[] = [];
  try {
    items.push(...collectLocalStorageItems());
  } catch {
    notes.push("localStorage の一覧を取得できませんでした。");
  }
  let dbListApi = false;
  try {
    const res = await listIdbItems(notes);
    items.push(...res.items);
    dbListApi = res.api;
  } catch {
    notes.push("IndexedDB の一覧を取得できませんでした。");
  }
  let cacheApi = false;
  try {
    const res = await listCacheItems(notes);
    items.push(...res.items);
    cacheApi = res.api;
  } catch {
    notes.push("キャッシュの一覧を取得できませんでした。");
  }
  let opfsApi = false;
  try {
    const res = await listOpfsItems();
    items.push(...res.items);
    opfsApi = res.api;
  } catch {
    /* OPFS unavailable is not an error */
  }
  return { items, dbListApi, cacheApi, opfsApi, notes };
}

/** On-demand size scan for IndexedDB / Cache Storage items. */
export async function measureStorageItem(item: StorageBreakdownItem): Promise<number | null> {
  if (item.kind === "indexeddb") return measureIndexedDb(item.raw);
  if (item.kind === "cache") return measureCache(item.raw);
  return null;
}

export interface StorageDeleteResult {
  /** Number of items (databases / caches / groups / dir entries) removed. */
  deleted: number;
  /** Items that could not be removed (e.g. blocked by an open tab). */
  failed: number;
  /** True when the target was protected and nothing was touched. */
  refused: boolean;
}

function deleteIdb(name: string): Promise<"deleted" | "failed"> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(name);
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok ? "deleted" : "failed");
      };
      req.onsuccess = () => finish(true);
      req.onerror = () => finish(false);
      req.onblocked = () => finish(false);
      setTimeout(() => finish(false), 5000);
    } catch {
      resolve("failed");
    }
  });
}

/** Delete exactly one breakdown item. Protected items are refused. */
export async function deleteStorageItem(item: StorageBreakdownItem): Promise<StorageDeleteResult> {
  if (!item.deletable) return { deleted: 0, failed: 0, refused: true };
  let ok = false;
  try {
    if (item.kind === "localstorage") {
      let removed = 0;
      for (const k of item.rawKeys ?? []) {
        try {
          rawRemoveItem(k);
          removed += 1;
        } catch {
          /* ignore */
        }
      }
      ok = removed > 0 || (item.rawKeys ?? []).length === 0;
    } else if (item.kind === "cache") {
      if (typeof caches !== "undefined") ok = await caches.delete(item.raw);
    } else if (item.kind === "indexeddb") {
      ok = (await deleteIdb(item.raw)) === "deleted";
    } else if (item.kind === "opfs") {
      const root = await opfsDirectory();
      if (root) {
        try {
          await root.removeEntry(item.raw, { recursive: true });
          ok = true;
        } catch {
          ok = false;
        }
      }
    }
  } catch {
    ok = false;
  }
  return { deleted: ok ? 1 : 0, failed: ok ? 0 : 1, refused: false };
}

/**
 * Delete every deletable item of one storage kind from the supplied
 * breakdown. Protected items (gate / keys / settings / vault…) are
 * skipped, never touched.
 */
export async function deleteStorageKind(
  kind: StorageKind,
  items: StorageBreakdownItem[],
): Promise<StorageDeleteResult> {
  let deleted = 0;
  let failed = 0;
  for (const item of items) {
    if (item.kind !== kind) continue;
    if (!item.deletable) continue;
    const res = await deleteStorageItem(item);
    deleted += res.deleted;
    failed += res.failed;
  }
  return { deleted, failed, refused: false };
}
