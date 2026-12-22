// Wave 8 (theme & flair) dictionary: the fake-crash easter egg,
// named theme presets + share codes, and live wallpapers.
// A separate module from wave8.ts (which belongs to the sharing
// batch); missing languages fall back to the Japanese key.
import { registerDict, type Dict } from "../i18n";

const dict: Dict = {
  // Fake crash easter egg.
  "お使いの Web OS で問題が発生したため、再起動する必要があります。エラー情報を収集しています。その後、自動的に再起動します。": {
    en: "Your Web OS ran into a problem and needs to restart. We're just collecting some error info, and then we'll restart for you.",
  },
  "完了": { en: "complete" },
  "この問題と可能な解決方法の詳細については、後でオンラインで検索してください。": {
    en: "For more information about this issue and possible fixes, search online later for:",
  },
  "停止コード:": { en: "Stop code:" },
  "※ これはイースターエッグのフェイク画面です。本物のエラーではありません。クリック／キー入力ですぐに戻ります。": {
    en: "* This is an easter-egg fake screen, not a real error. Click or press any key to go back instantly.",
  },
  "ブルースクリーンを表示（ジョーク）": { en: "Show the blue screen (joke)" },
  "カーネルパニックを表示（ジョーク）": { en: "Show a kernel panic (joke)" },
  "イースターエッグ": { en: "Easter egg" },

  // Live wallpapers.
  "ライブ壁紙": { en: "Live wallpapers" },
  "流れるグラデーション": { en: "Flowing Gradient" },
  "漂う粒子": { en: "Drifting Particles" },
  "ゆらぐ波": { en: "Swaying Waves" },
  "アニメーションする壁紙です。「動きを減らす」設定がオンのとき、タブが裏側のとき、電池残量が少ないときは自動で止まります。": {
    en: "Animated wallpapers. They pause automatically when Reduce Motion is on, when the tab is in the background, or when the battery is low.",
  },

  // Theme presets & share codes.
  "テーマプリセット": { en: "Theme presets" },
  "今の見た目（壁紙・アクセント色・シェルテーマなど）に名前を付けて保存し、いつでも切り替えられます。": {
    en: "Save your current look (wallpaper, accent colour, shell theme…) under a name and switch back to it any time.",
  },
  "プリセットの名前": { en: "Preset name" },
  "現在の見た目を保存": { en: "Save current look" },
  "プリセットを保存しました": { en: "Preset saved" },
  "まだプリセットがありません": { en: "No presets yet" },
  "プリセットを適用しました": { en: "Preset applied" },
  "コードをコピー": { en: "Copy code" },
  "共有コード": { en: "Share code" },
  "見た目を短いコードにして共有できます。コードを受け取った人は下の欄に貼り付けて読み込めます（カスタム画像そのものはコードに含まれません）。": {
    en: "Turn your look into a short code to share. Anyone can paste the code below to load it (a custom wallpaper image itself is not included in the code).",
  },
  "現在の見た目のコードをコピー": { en: "Copy a code for the current look" },
  "共有コードを貼り付け": { en: "Paste a share code" },
  "コードで読み込む": { en: "Load from code" },
  "共有コードをコピーしました": { en: "Share code copied" },
  "共有コードを読み込めませんでした（形式が違うようです）": {
    en: "Could not load that share code (it doesn't look like one)",
  },
  "共有コードを適用しました": { en: "Share code applied" },
};

registerDict(dict);
