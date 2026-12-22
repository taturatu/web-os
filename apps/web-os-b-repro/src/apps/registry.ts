import { appVersion } from "./appVersions";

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
    icon: "🌐",
    description: "Browse any site through the Ultraviolet + Wisp proxy",
  },
  {
    id: "appstore",
    title: "App Store",
    icon: "🛍️",
    description: "アプリのインストール / アンインストール",
  },
  {
    id: "whatsnew",
    title: "新機能紹介",
    icon: "✨",
    description: "アップデートで追加された新機能の紹介（更新後に自動で開きます）",
  },
  {
    id: "linux",
    title: "Linux (v86)",
    icon: "🐧",
    description: "A real x86 Linux running in WebAssembly",
  },
  { id: "terminal", title: "ターミナル", icon: "⌨️", description: "疑似シェル（help / ls / open など）" },
  { id: "notepad", title: "メモ帳", icon: "📝", description: "複数メモをブラウザ内に自動保存" },
  { id: "codeeditor", title: "コードエディタ", icon: "🧑‍💻", description: "タブ編集・JS実行つき、localStorage保存" },
  { id: "files", title: "ファイル", icon: "🗂️", description: "Chromeの実フォルダを読み書き（File System Access）" },
  { id: "settings", title: "設定", icon: "⚙️", description: "壁紙・テーマ色・時計形式" },
  { id: "calculator", title: "電卓", icon: "🧮", description: "四則演算とパーセント" },
  { id: "clock", title: "時計・タイマー", icon: "⏰", description: "時計 / ストップウォッチ / タイマー / アラーム" },
  { id: "calendar", title: "カレンダー", icon: "📅", description: "月表示と日ごとの予定メモ" },
  { id: "weather", title: "天気", icon: "🌤️", description: "Open-Meteoで久留米の天気を表示" },
  { id: "taskmanager", title: "タスクマネージャ", icon: "📊", description: "ウィンドウ一覧と疑似メーター" },
  { id: "music", title: "音楽", icon: "🎵", description: "Audiusの実音源を検索・ストリーミング再生する実アプリ（簡易シンセも内蔵）" },
  { id: "photos", title: "フォト", icon: "🖼️", description: "picsum.photos の実写真を閲覧する実アプリ（撮影者クレジット付き）" },
  { id: "paint", title: "ペイント", icon: "🎨", description: "Canvasお絵描き、PNG保存" },
  { id: "camera", title: "カメラ", icon: "📷", description: "getUserMediaプレビューと撮影" },
  { id: "minesweeper", title: "マインスイーパ", icon: "💣", description: "10×10・地雷15個" },
  { id: "snake", title: "スネーク", icon: "🐍", description: "矢印キーで操作" },
  { id: "game2048", title: "2048", icon: "🔢", description: "タイルを合体させて2048を目指す" },
  { id: "memory", title: "神経衰弱", icon: "🃏", description: "絵文字ペア合わせ" },
  { id: "breakout", title: "ブロック崩し", icon: "🧱", description: "パドルでボールを跳ね返す" },
  { id: "othello", title: "オセロ", icon: "⚫", description: "簡易AI（白）と対戦" },
  { id: "todo", title: "タスクリスト", icon: "✅", description: "チェック式ToDo、自動保存" },
  { id: "pomodoro", title: "ポモドーロ", icon: "🍅", description: "25分集中＋休憩のサイクルタイマー" },
  { id: "unitconverter", title: "単位変換", icon: "📐", description: "長さ・重さ・温度・速さ・データ量" },
  { id: "qrcode", title: "QRコード生成", icon: "🔳", description: "テキスト/URLからQRを作成、PNG保存" },
  { id: "dice", title: "サイコロ＆ルーレット", icon: "🎲", description: "サイコロと抽選ルーレット" },
  { id: "markdown", title: "マークダウン", icon: "✍️", description: "書くと同時にプレビュー、自動保存" },
  { id: "jsonformatter", title: "JSON整形", icon: "🧾", description: "整形・圧縮・検証、エラー位置表示" },
  { id: "passwordgen", title: "パスワード生成", icon: "🔑", description: "安全な乱数で強力パスワードを作成" },
  { id: "bmi", title: "BMI計算", icon: "⚖️", description: "BMI判定と記録グラフ代わりの履歴" },
  { id: "colortools", title: "カラーツール", icon: "🌈", description: "HEX/RGB/HSL変換・パレット・コントラスト比" },
  { id: "texttools", title: "テキストツール", icon: "🔤", description: "文字数・行ソート・重複削除・Base64変換" },
  {
    id: "about",
    title: "About Web OS",
    icon: "ℹ️",
    description: "What this is and how it works",
  },
  // ---- 2026-11-24 追加の100アプリ（packs配下、遅延読み込み） ----
  { id: "expense", title: "家計簿", icon: "🧾", description: "支出の記録・カテゴリ別集計" },
  { id: "loan", title: "ローン計算", icon: "🏠", description: "元利均等の返済シミュレーション" },
  { id: "compound", title: "複利計算", icon: "📈", description: "積立と複利の成長シミュレーション" },
  { id: "taxcalc", title: "税金計算", icon: "💴", description: "消費税と所得税の概算" },
  { id: "splitbill", title: "割り勘計算", icon: "🍻", description: "端数を丸めた割り勘" },
  { id: "discount", title: "割引計算", icon: "🏷️", description: "％オフと二重割引の計算" },
  { id: "currency", title: "通貨換算", icon: "💱", description: "実レートで主要通貨を換算（無料API・毎日更新）" },
  { id: "savings", title: "貯金プラン", icon: "🐷", description: "目標額までの毎月積立額" },
  { id: "worldclock", title: "世界時計", icon: "🌍", description: "世界の主要都市の現在時刻" },
  { id: "countdown", title: "カウントダウン", icon: "⏳", description: "目標日までの残り日数" },
  { id: "agecalc", title: "年齢計算", icon: "🎂", description: "満年齢と生まれてからの日数" },
  { id: "datecalc", title: "日数計算", icon: "📆", description: "2つの日付の差と営業日" },
  { id: "tzconvert", title: "タイムゾーン変換", icon: "🕐", description: "都市間の時刻変換" },
  { id: "multitimer", title: "マルチタイマー", icon: "⏱️", description: "複数のタイマーを同時並行" },
  { id: "chessclock", title: "対戦タイマー", icon: "♟️", description: "2人対戦用のチェスクロック" },
  { id: "scicalc", title: "関数電卓", icon: "🔬", description: "三角関数・対数・累乗の計算" },
  { id: "baseconv", title: "進数変換", icon: "🔟", description: "2/8/10/16進数の相互変換" },
  { id: "roman", title: "ローマ数字変換", icon: "🏛️", description: "数字⇔ローマ数字" },
  { id: "fraction", title: "分数計算", icon: "➗", description: "分数の四則演算と約分" },
  { id: "equation", title: "二次方程式", icon: "📐", description: "解の公式で二次方程式を解く" },
  { id: "primes", title: "素数チェッカー", icon: "🔍", description: "素数判定と一覧生成" },
  { id: "gcdlcm", title: "公約数・公倍数", icon: "✖️", description: "最大公約数と最小公倍数" },
  { id: "ratio", title: "比率ソルバー", icon: "⚖️", description: "比例式の未知数を解く" },
  { id: "percent", title: "パーセント計算", icon: "💯", description: "割合・増減の計算" },
  { id: "diff", title: "テキスト比較", icon: "🔀", description: "行単位の差分チェック" },
  { id: "wordfreq", title: "単語頻度", icon: "📊", description: "文章中の単語の出現回数" },
  { id: "regex", title: "正規表現テスター", icon: "🧪", description: "正規表現のマッチ確認" },
  { id: "urlcodec", title: "URLエンコード", icon: "🔗", description: "URLエンコード/デコード" },
  { id: "htmlentity", title: "HTMLエンティティ", icon: "🏷️", description: "HTML特殊文字のエスケープ" },
  { id: "csvjson", title: "CSV⇔JSON変換", icon: "🔄", description: "CSVとJSONの相互変換" },
  { id: "zenkaku", title: "全角・半角変換", icon: "🔤", description: "全角⇔半角の相互変換" },
  { id: "kana", title: "かな変換", icon: "あ", description: "ひらがな⇔カタカナ変換" },
  { id: "morse", title: "モールス信号", icon: "📡", description: "モールス変換と音再生" },
  { id: "dummytext", title: "ダミーテキスト", icon: "📄", description: "日本語ダミー文章の生成" },
  { id: "hash", title: "ハッシュ生成", icon: "🔐", description: "SHA-1/256/384/512ハッシュ" },
  { id: "uuid", title: "UUID生成", icon: "🆔", description: "UUIDの一括生成" },
  { id: "pwcheck", title: "パスワード強度", icon: "🛡️", description: "エントロピーによる強度判定" },
  { id: "htmlpreview", title: "HTMLプレビュー", icon: "🌐", description: "HTMLをその場で表示" },
  { id: "gradient", title: "グラデーション", icon: "🎨", description: "CSSグラデーション生成" },
  { id: "asciiart", title: "アスキーアート", icon: "🔠", description: "文字を大きなAAに変換" },
  { id: "barcode", title: "バーコード生成", icon: "📊", description: "Code128バーコード作成" },
  { id: "tdee", title: "消費カロリー計算", icon: "🔥", description: "基礎代謝とTDEEの計算" },
  { id: "bodyfat", title: "体脂肪率計算", icon: "📏", description: "周囲径からの推定" },
  { id: "pace", title: "ランペース計算", icon: "🏃", description: "ペースと予想タイム" },
  { id: "weightlog", title: "体重記録", icon: "⚖️", description: "毎日の体重とグラフ" },
  { id: "bplog", title: "血圧記録", icon: "❤️", description: "血圧の記録と判定" },
  { id: "waterlog", title: "水分補給", icon: "💧", description: "1日の水分量トラッカー" },
  { id: "sleepcalc", title: "睡眠サイクル計算", icon: "😴", description: "90分サイクルで就寝・起床時刻" },
  { id: "breathing", title: "呼吸エクササイズ", icon: "🌬️", description: "ボックス呼吸のガイド" },
  { id: "habit", title: "習慣トラッカー", icon: "🌱", description: "習慣の継続記録と連続日数" },
  { id: "booklog", title: "読書記録", icon: "📚", description: "読んだ本の記録と評価" },
  { id: "duedate", title: "出産予定日計算", icon: "👶", description: "予定日と妊娠週数の目安" },
  { id: "petage", title: "ペット年齢換算", icon: "🐾", description: "犬・猫の人間年齢換算" },
  { id: "wareki", title: "和暦変換", icon: "📜", description: "西暦⇔和暦と干支" },
  { id: "cooking", title: "料理の換算", icon: "🍳", description: "g⇔大さじ・カップ換算" },
  { id: "shoesize", title: "サイズ換算（靴）", icon: "👟", description: "JP/US/UK/EUサイズ換算" },
  { id: "fuel", title: "燃費計算", icon: "⛽", description: "燃費と燃料代の計算" },
  { id: "flashcards", title: "フラッシュカード", icon: "🗂️", description: "暗記カードの作成と学習" },
  { id: "mathdrill", title: "計算ドリル", icon: "✏️", description: "60秒の四則演算ドリル" },
  { id: "kanjiquiz", title: "漢字読みクイズ", icon: "📖", description: "難読漢字の読みクイズ" },
  { id: "englishquiz", title: "英単語クイズ", icon: "🔤", description: "英単語の意味当てクイズ" },
  { id: "prefquiz", title: "都道府県クイズ", icon: "🗾", description: "県庁所在地クイズ" },
  { id: "capitalquiz", title: "世界の首都クイズ", icon: "🌏", description: "国名から首都を当てる" },
  { id: "periodictable", title: "元素周期表", icon: "⚗️", description: "全118元素の周期表" },
  { id: "typingtest", title: "タイピングテスト", icon: "⌨️", description: "WPMと正確さの測定" },
  { id: "metronome", title: "メトロノーム", icon: "🎵", description: "BPMと拍子に合わせたクリック" },
  { id: "piano", title: "ピアノ", icon: "🎹", description: "WebAudioピアノ鍵盤" },
  { id: "drumpad", title: "ドラムパッド", icon: "🥁", description: "シンセドラムとデモビート" },
  { id: "tuner", title: "チューナー", icon: "🎻", description: "マイクで音程を測定" },
  { id: "pitchtraining", title: "音感トレーニング", icon: "👂", description: "鳴った音を当てるクイズ" },
  { id: "ambient", title: "環境音", icon: "🎶", description: "雨・波などの合成環境音" },
  { id: "imgfilter", title: "画像フィルター", icon: "🖼️", description: "写真にフィルターを適用" },
  { id: "imgresize", title: "画像リサイズ", icon: "📐", description: "サイズ変更とJPEG圧縮" },
  { id: "imgconvert", title: "画像形式変換", icon: "🔄", description: "PNG/JPEG/WebP変換" },
  { id: "pixelart", title: "ドット絵エディタ", icon: "👾", description: "16×16ドット絵とPNG保存" },
  { id: "imgcolorpick", title: "画像カラーピッカー", icon: "🎯", description: "画像から色を取得" },
  { id: "collage", title: "コラージュ作成", icon: "🧩", description: "複数画像をグリッド合成" },
  { id: "simon", title: "サイモン", icon: "🔴", description: "色と音の順番を覚えるゲーム" },
  { id: "lightsout", title: "ライツアウト", icon: "💡", description: "全部のライトを消すパズル" },
  { id: "mastermind", title: "マスターマインド", icon: "🎯", description: "隠れた色の並びを当てる" },
  { id: "hangman", title: "ハングマン", icon: "🔤", description: "英単語の文字当てゲーム" },
  { id: "wordle", title: "ワードル風", icon: "🟩", description: "5文字英単語当て" },
  { id: "sudoku", title: "数独", icon: "9️⃣", description: "自動生成の数独パズル" },
  { id: "nonogram", title: "ノノグラム", icon: "⬛", description: "お絵かきロジック" },
  { id: "hanoi", title: "ハノイの塔", icon: "🗼", description: "円盤を移す古典パズル" },
  { id: "gomoku", title: "五目並べ", icon: "⚫", description: "CPUと五目並べ対戦" },
  { id: "connect4", title: "四目並べ", icon: "🔴", description: "落として4つ並べる対戦" },
  { id: "flappy", title: "フラッピー風", icon: "🐤", description: "タップで羽ばたくアクション" },
  { id: "pong", title: "ポン", icon: "🏓", description: "CPUとピンポン対戦" },
  { id: "mole", title: "もぐらたたき", icon: "🔨", description: "30秒の反射ゲーム" },
  { id: "slots", title: "スロット", icon: "🎰", description: "クレジット式スロットマシン" },
  { id: "blackjack", title: "ブラックジャック", icon: "🃏", description: "ディーラーと21対決" },
  { id: "highlow", title: "ハイ＆ロー", icon: "🎴", description: "次のカードの高低当て" },
  { id: "omikuji", title: "おみくじ", icon: "⛩️", description: "今日の運勢を引く" },
  { id: "bingo", title: "ビンゴ", icon: "🎱", description: "カードと番号抽選" },
  { id: "teamsplit", title: "チーム分け", icon: "👥", description: "ランダムにチーム分け" },
  { id: "scoreboard", title: "スコアボード", icon: "🏆", description: "複数人の得点管理" },
  { id: "voicerec", title: "ボイスレコーダ", icon: "🎙️", description: "マイクで録音して再生" },
  { id: "tts", title: "テキスト読み上げ", icon: "🔊", description: "文章を音声で読み上げ" },
  { id: "emoji", title: "絵文字ピッカー", icon: "😀", description: "検索してタップでコピー" },
  // ---- 2026-11-25 追加のゲーム18本（packs/games3・games4、遅延読み込み） ----
  { id: "slidepuzzle", title: "15パズル", icon: "🧩", description: "数字タイルを順番に並べるスライディングパズル" },
  { id: "flood", title: "フラッドフィル", icon: "🎨", description: "色を広げて盤面を一色にするパズル" },
  { id: "pegsolitaire", title: "ペグソリティア", icon: "🔴", description: "ペグを消していって最後の1つを目指す" },
  { id: "colormatch", title: "色合わせ", icon: "🌈", description: "お題の色をRGBスライダーで再現する" },
  { id: "reaction", title: "反射神経テスト", icon: "⚡", description: "緑になったらタップ、反応速度を測定" },
  { id: "aim", title: "的当て", icon: "🎯", description: "現れる的をタップしてスコアを競う" },
  { id: "stacker", title: "タワースタック", icon: "🗼", description: "タイミングよくブロックを積み上げる" },
  { id: "oddone", title: "まちがい探し", icon: "🔍", description: "1つだけ違う絵文字を見つける" },
  { id: "nummemory", title: "数字記憶", icon: "🔢", description: "表示された数字を覚えて入力する" },
  { id: "gridmemory", title: "グリッド記憶", icon: "🟦", description: "光ったマスの位置を覚えて再現する" },
  { id: "tictactoe", title: "三目並べ", icon: "⭕", description: "CPUと○×対戦" },
  { id: "dotsboxes", title: "ドット＆ボックス", icon: "⬜", description: "線を引いて箱を取り合う対戦ゲーム" },
  { id: "war", title: "ウォー", icon: "🃏", description: "カードの強さで勝負するトランプゲーム" },
  { id: "baccarat", title: "バカラ", icon: "🎴", description: "プレイヤーとバンカーの勝敗を予想" },
  { id: "roulette", title: "ルーレット", icon: "🎡", description: "赤黒・数字に賭けるルーレット" },
  { id: "yacht", title: "ヨットダイス", icon: "🎲", description: "5つのダイスで役を作る" },
  { id: "shooter", title: "シューティング", icon: "🚀", description: "自機を操って隕石を撃ち落とす" },
  { id: "stroop", title: "ストループテスト", icon: "🧠", description: "文字の色を答える脳トレゲーム" },
  // ---- 2026-11-25 追加のOS機能30個（packs/system2・system3・osapps・files2・media2・prod、遅延読み込み） ----
  { id: "users", title: "ユーザー", icon: "👥", description: "複数ユーザーの作成・切替とパスワード管理" },
  { id: "sysmonitor", title: "システムモニタ", icon: "📈", description: "メモリ・FPS・稼働時間の実測モニタ" },
  { id: "storageinfo", title: "ストレージ", icon: "💾", description: "使用量とキー別のデータ内訳" },
  { id: "deviceinfo", title: "デバイス情報", icon: "📱", description: "端末・画面・GPUなどの実情報" },
  { id: "battery", title: "バッテリー", icon: "🔋", description: "残量と充電状態（実値）" },
  { id: "network", title: "ネットワーク情報", icon: "📶", description: "接続種別・応答時間・速度の実測" },
  { id: "vfiles", title: "仮想ファイル", icon: "🗄️", description: "OS内蔵の仮想ファイルシステム" },
  { id: "trash", title: "ゴミ箱", icon: "🗑️", description: "削除したファイルの復元と完全削除" },
  { id: "ziptool", title: "ZIPツール", icon: "🗜️", description: "ZIPの作成と展開" },
  { id: "clipboardhist", title: "クリップボード履歴", icon: "📋", description: "コピーしたテキストの履歴" },
  { id: "notifcenter", title: "通知センター", icon: "🔔", description: "OS内通知の集約と履歴" },
  { id: "recentapps", title: "最近使ったアプリ", icon: "🕘", description: "使用履歴と頻度の表示" },
  { id: "quicksettings", title: "クイック設定", icon: "🎛️", description: "よく使う設定と画面制御のまとめ" },
  { id: "wallpapers", title: "壁紙スタジオ", icon: "🏞️", description: "生成壁紙と画像壁紙の適用" },
  { id: "backup", title: "バックアップと復元", icon: "💽", description: "OSデータの書き出しと読み込み" },
  { id: "permissions", title: "権限マネージャ", icon: "🛡️", description: "カメラ・マイク等の許可状態" },
  { id: "sensors", title: "センサーと位置情報", icon: "🧭", description: "傾き・加速度・GPSの実値" },
  { id: "avcheck", title: "カメラ・マイクチェック", icon: "🎥", description: "入出力デバイスの確認と音量テスト" },
  { id: "vault", title: "パスワード金庫", icon: "🔐", description: "AES-GCM暗号化の資格情報保管" },
  { id: "pdfview", title: "PDFビューア", icon: "📕", description: "PDFファイルを内蔵ビューアで表示" },
  { id: "imgview", title: "画像ビューア", icon: "🔍", description: "拡大・回転できる画像ビューア" },
  { id: "videoplayer", title: "動画プレイヤー", icon: "🎬", description: "端末内の動画ファイル再生" },
  { id: "audioplayer", title: "オーディオプレイヤー", icon: "🎧", description: "端末内の音声ファイル再生" },
  { id: "qrscan", title: "QRリーダー", icon: "📷", description: "カメラと画像からQRを読み取り" },
  { id: "screenrec", title: "画面レコーダー", icon: "⏺️", description: "画面を録画してWebMで保存" },
  { id: "stickynotes", title: "付箋メモ", icon: "🗒️", description: "色つき付箋のメモボード" },
  { id: "eyedropper", title: "スポイト", icon: "💧", description: "画面上の色を取得（EyeDropper）" },
  { id: "speechmemo", title: "音声入力メモ", icon: "🎤", description: "音声認識でメモを作成" },
  { id: "contacts", title: "連絡先", icon: "📇", description: "連絡先の管理とvCard入出力" },
  { id: "spreadsheet", title: "表計算ミニ", icon: "📊", description: "数式対応の簡易スプレッドシート" },
  // ---- 2026-11-25 日次追加の4アプリ（packs/daily1、遅延読み込み） ----
  { id: "sokoban", title: "倉庫番", icon: "📦", description: "箱を全部ゴールへ運ぶ古典パズル、全3面・戻す機能つき" },
  { id: "shoppinglist", title: "買い物リスト", icon: "🛒", description: "個数・単価つき買い物メモ、合計見込みと購入済み集計" },
  { id: "intervaltimer", title: "インターバルタイマー", icon: "🏃", description: "運動と休憩を繰り返すラウンドタイマー、音で切替通知" },
  { id: "cipher", title: "暗号ツール", icon: "🕵️", description: "シーザー／ROT13／アトバシュ／逆順／ヴィジュネル暗号の変換" },
  // ---- Scratch（公式エディタをプロキシ経由で表示） ----
  { id: "scratch", title: "Scratch", icon: "🐱", description: "ブロックを組んでスプライトを動かすビジュアルプログラミング（公式Scratchエディタ、.sb3保存可）" },
  // ---- AI系（おちゃこAI／おちゃ導線／翻訳） ----
  { id: "ochako", title: "おちゃこAI", icon: "🤖", description: "自作AI「おちゃこ」とのチャット（公開サイトをそのまま表示、ブラウザ内で推論）" },
  { id: "ocha", title: "おちゃに話す", icon: "🍵", description: "あなたのClaude（おちゃ）＝ muse.ai をこのウィンドウ内で開く（プロキシ経由）" },
  { id: "translate", title: "翻訳", icon: "🗣️", description: "音声入力対応のリアルタイム翻訳（MyMemory・無料・キー不要）、日⇔英ほか14言語、読み上げ付き" },
  // ---- Webサービス専用アプリ20本（実サービスをプロキシ経由で表示、汎用ServiceApp） ----
  { id: "youtube", title: "YouTube", icon: "▶️", description: "YouTubeをこのウィンドウ内で開く（プロキシ経由、視聴可）" },
  { id: "youtubemusic", title: "YouTube Music", icon: "🎶", description: "YouTube Musicをこのウィンドウ内で開く（プロキシ経由）" },
  { id: "x", title: "X", icon: "✖️", description: "X（旧Twitter）をこのウィンドウ内で開く（プロキシ経由、閲覧中心）" },
  { id: "instagram", title: "Instagram", icon: "📸", description: "Instagramをこのウィンドウ内で開く（プロキシ経由、ログイン画面／公開ページまで）" },
  { id: "tiktok", title: "TikTok", icon: "🎵", description: "ログインなしでおすすめ動画をスクロール視聴できる実アプリ（URL貼り付け再生も可）" },
  { id: "twitch", title: "Twitch", icon: "🎥", description: "Twitchをこのウィンドウ内で開く（プロキシ経由、視聴可）" },
  { id: "mercari", title: "メルカリ", icon: "🏪", description: "メルカリをこのウィンドウ内で開く（プロキシ経由、閲覧中心）" },
  { id: "spotify", title: "Spotify", icon: "🟢", description: "SpotifyのWebプレイヤーをこのウィンドウ内で開く（プロキシ経由、閲覧と試聴まで）" },
  { id: "googlemaps", title: "Google マップ", icon: "🗺️", description: "Google マップをこのウィンドウ内で開く（プロキシ経由、地図表示・検索可）" },
  { id: "gmail", title: "Gmail", icon: "✉️", description: "Gmailをこのウィンドウ内で開く（プロキシ経由、Googleのログイン画面まで）" },
  { id: "googledrive", title: "Google ドライブ", icon: "☁️", description: "Google ドライブをこのウィンドウ内で開く（プロキシ経由、Googleのログイン画面まで）" },
  { id: "wikipedia", title: "Wikipedia", icon: "📖", description: "MediaWiki公式APIで記事を検索・閲覧する実アプリ（プロキシ不使用）" },
  { id: "github", title: "GitHub", icon: "🐙", description: "GitHub公式APIで検索・閲覧する実アプリ（プロキシ不使用）" },
  { id: "amazon", title: "Amazon.co.jp", icon: "📦", description: "Amazon.co.jpをこのウィンドウ内で開く（プロキシ経由、開ける時と開けない時あり）" },
  { id: "niconico", title: "ニコニコ動画", icon: "📺", description: "ニコニコ動画をこのウィンドウ内で開く（プロキシ経由、視聴可）" },
  { id: "pixiv", title: "pixiv", icon: "🖌️", description: "pixivをこのウィンドウ内で開く（プロキシ経由、閲覧中心）" },
  { id: "note", title: "note", icon: "📓", description: "noteをこのウィンドウ内で開く（プロキシ経由、閲覧可）" },
  { id: "yahoo", title: "Yahoo! JAPAN", icon: "📰", description: "Yahoo! JAPANをこのウィンドウ内で開く（プロキシ経由、閲覧可）" },
  { id: "reddit", title: "Reddit", icon: "👽", description: "Redditをこのウィンドウ内で開く（プロキシ経由、閲覧中心）" },
  { id: "bluesky", title: "Bluesky", icon: "🦋", description: "公開フィード・検索・プロフィールを公式APIで見る実アプリ（プロキシ不使用）" },
];

export const APPS: AppDef[] = APPS_RAW.map((a) => ({ ...a, version: appVersion(a.id) }));

/* ---------------- ジャンル（アプリストアの分類） ---------------- */
export interface GenreDef {
  id: string;
  label: string;
  icon: string;
}

export const GENRES: GenreDef[] = [
  { id: "game", label: "ゲーム", icon: "🎮" },
  { id: "money", label: "お金・家計", icon: "💰" },
  { id: "time", label: "時間・日付", icon: "⏰" },
  { id: "calc", label: "計算", icon: "🧮" },
  { id: "text", label: "テキスト", icon: "📝" },
  { id: "dev", label: "開発・ツール", icon: "🛠️" },
  { id: "health", label: "健康", icon: "❤️" },
  { id: "life", label: "暮らし", icon: "🏠" },
  { id: "learn", label: "学び", icon: "📚" },
  { id: "music", label: "音楽", icon: "🎵" },
  { id: "image", label: "画像・カメラ", icon: "🖼️" },
  { id: "fun", label: "お楽しみ", icon: "🎉" },
  { id: "system", label: "システム", icon: "⚙️" },
  { id: "ai", label: "AI", icon: "🤖" },
  { id: "web", label: "Webサービス", icon: "🌐" },
];

const GENRE_GROUPS: Record<string, string[]> = {
  game: [
    "minesweeper", "snake", "game2048", "memory", "breakout", "othello",
    "simon", "lightsout", "mastermind", "hangman", "wordle", "sudoku",
    "nonogram", "hanoi", "gomoku", "connect4", "flappy", "pong", "mole",
    "slots", "blackjack", "highlow",
    "slidepuzzle", "flood", "pegsolitaire", "colormatch", "reaction", "aim",
    "stacker", "oddone", "nummemory", "gridmemory", "tictactoe", "dotsboxes",
    "war", "baccarat", "roulette", "yacht", "shooter", "stroop",
  ],
  money: ["expense", "loan", "compound", "taxcalc", "splitbill", "discount", "currency", "savings"],
  time: ["clock", "calendar", "pomodoro", "worldclock", "countdown", "agecalc", "datecalc", "tzconvert", "multitimer", "chessclock"],
  calc: ["calculator", "unitconverter", "scicalc", "baseconv", "roman", "fraction", "equation", "primes", "gcdlcm", "ratio", "percent"],
  text: ["notepad", "markdown", "texttools", "diff", "wordfreq", "regex", "urlcodec", "htmlentity", "csvjson", "zenkaku", "kana", "morse", "dummytext"],
  dev: ["codeeditor", "jsonformatter", "passwordgen", "qrcode", "colortools", "hash", "uuid", "pwcheck", "htmlpreview", "gradient", "asciiart", "barcode"],
  health: ["bmi", "tdee", "bodyfat", "pace", "weightlog", "bplog", "waterlog", "sleepcalc", "breathing"],
  life: ["todo", "weather", "habit", "booklog", "duedate", "petage", "wareki", "cooking", "shoesize", "fuel"],
  learn: ["flashcards", "mathdrill", "kanjiquiz", "englishquiz", "prefquiz", "capitalquiz", "periodictable", "typingtest"],
  music: ["music", "metronome", "piano", "drumpad", "tuner", "pitchtraining", "ambient"],
  image: ["photos", "paint", "camera", "imgfilter", "imgresize", "imgconvert", "pixelart", "imgcolorpick", "collage"],
  fun: ["dice", "omikuji", "bingo", "teamsplit", "scoreboard", "voicerec", "tts", "emoji"],
  system: [
    "browser", "appstore", "linux", "terminal", "files", "settings", "taskmanager", "about",
    "users", "sysmonitor", "storageinfo", "deviceinfo", "battery", "network", "vfiles",
    "trash", "ziptool", "clipboardhist", "notifcenter", "recentapps", "quicksettings",
    "wallpapers", "backup", "permissions", "sensors", "avcheck", "vault", "pdfview",
    "screenrec", "qrscan", "stickynotes", "speechmemo",
  ],
};

// 2026-11-25 OS機能30個のうち、システム以外へ割り当てるもの
GENRE_GROUPS.image.push("imgview", "eyedropper", "videoplayer");
GENRE_GROUPS.music.push("audioplayer");
GENRE_GROUPS.life.push("contacts");
GENRE_GROUPS.calc.push("spreadsheet");
// 2026-11-25 日次追加分
GENRE_GROUPS.game.push("sokoban");
GENRE_GROUPS.system.push("whatsnew");
GENRE_GROUPS.life.push("shoppinglist");
GENRE_GROUPS.health.push("intervaltimer");
GENRE_GROUPS.dev.push("cipher");
// Scratch は学び（教育・プログラミング）
GENRE_GROUPS.learn.push("scratch");
// AI系アプリ
GENRE_GROUPS.ai = ["ochako", "ocha", "translate"];
// Webサービス専用アプリ20本
GENRE_GROUPS.web = [
  "youtube", "youtubemusic", "x", "instagram", "tiktok", "twitch", "mercari",
  "spotify", "googlemaps", "gmail", "googledrive", "wikipedia", "github",
  "amazon", "niconico", "pixiv", "note", "yahoo", "reddit", "bluesky",
];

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
  return APPS.find((a) => a.id === id) ?? APPS[APPS.length - 1];
}
