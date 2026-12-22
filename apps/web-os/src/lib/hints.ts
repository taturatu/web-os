import { useEffect, useState } from "react";

/**
 * 使い方の種 (Wave 10 B10): a deck of small "did you know" cards
 * about the OS itself. One card surfaces quietly — in the desktop
 * widget and in the 使い方の種 app — and read cards get a mark so
 * the deck can keep dealing the unread ones. Content is drawn
 * from the real feature set (keyboard shortcuts, Spotlight,
 * modes, the data vault…); when a new OS feature ships, add one
 * card here alongside the whatsnew decision.
 *
 * Read state rides the per-user localStorage namespacing.
 */

export interface HintCard {
  id: string;
  title: string;
  body: string;
}

export const HINT_CARDS: HintCard[] = [
  { id: "spotlight", title: "まるごと検索", body: "Ctrl+K（または Alt+Space）で検索窓が開きます。アプリだけでなく、メモの本文・やること・ファイルの名前まで探せます。" },
  { id: "spotlight-cmd", title: "検索窓のコマンド", body: "検索窓で「>」から始めるとコマンドモード。> theme でテーマ切替、> timer 5 で5分タイマー、> lock で画面ロックができます。" },
  { id: "romaji", title: "ローマ字でも探せる", body: "検索はローマ字打ちにも対応。「memo」と打てばメモ帳、「dentaku」なら電卓が候補に出ます。かな・カナの違いも吸収します。" },
  { id: "snap", title: "ウィンドウを端へ", body: "ウィンドウを画面の端へドラッグすると、半分や4分の1の大きさにピタッと吸着します。並べて作業するときに便利です。" },
  { id: "desktops", title: "仮想デスクトップ", body: "タスクバーのデスクトップ切り替えで、作業ごとに画面を分けられます。勉強用と遊び用を分ける、といった使い方ができます。" },
  { id: "modes", title: "モードで一括切替", body: "「モード」は壁紙・テーマ・開くアプリの組み合わせを名前つきで保存し、ワンタップで切り替える仕組みです。Spotlight からも適用できます。" },
  { id: "vault", title: "データ暗号化", body: "設定の「データ暗号化」をオンにすると、メモやファイルの中身がパスフレーズで暗号化されます。ロック中は中身が読めません。" },
  { id: "loginhistory", title: "アカウントの足あと", body: "設定のアカウント欄に、ロック解除が成功した日時の記録が残ります。身に覚えのない解除がないか見返せます。" },
  { id: "notify", title: "お知らせの交通整理", body: "設定の通知パネルで、通知を種類ごとに止められます。同じ通知が重なったときは自動で1件にまとまります。" },
  { id: "offline", title: "オフライン準備", body: "アプリは事前にコードを保存しておくと、通信がなくても開けます。設定の「設定の保険」から手動で準備・取り外しもできます。" },
  { id: "settings-safety", title: "設定の保険", body: "設定を読み込む（インポート）とき、その直前の設定が自動で退避されます。失敗しても「設定の保険」から戻せます。" },
  { id: "usage", title: "アプリの使われ具合", body: "設定に、アプリごとの起動回数と最終利用日時の記録があります。よく使うアプリの見直しにどうぞ。" },
  { id: "pin", title: "よく使うピンボード", body: "スタートメニューのアプリを右クリック（長押し）すると「ピン留め」でき、メニューの最上段に並びます。" },
  { id: "quicksettings", title: "クイック設定", body: "タスクバーの右端やコントロールセンターから、Wi-Fi風の見た目で明るさやモードを素早く切り替えられます。" },
  { id: "clipboard", title: "クリップボード履歴", body: "コピーした文字列は履歴に残り、あとから貼り直せます。タスクバーのクリップボードアイコンから開きます。" },
  { id: "screenshot", title: "画面の切り取り", body: "範囲を選んでスクリーンショットを撮る道具があります。撮った画像はファイルに保存できます。" },
  { id: "widgets", title: "デスクトップウィジェット", body: "時計・天気・付箋・システムのカードはドラッグで動かせ、×で隠せます。設定の外観から再表示もできます。" },
  { id: "widgets-off", title: "画面をすっきり", body: "設定でデスクトップウィジェット全体をオフにもできます。壁紙だけの静かな画面にもできます。" },
  { id: "store", title: "アプリの追加", body: "アプリストアからアプリを追加できます。オフライン準備が済んだアプリには印が付きます。" },
  { id: "backup", title: "バックアップ", body: "バックアップアプリで、この端末のデータをファイルに書き出せます。暗号化して書き出すこともできます。" },
  { id: "guest", title: "ゲスト利用", body: "ゲストとして使うと、自分のデータを残さずに一時利用できます。ゲストのデータは終了時に消えます。" },
  { id: "lock", title: "すぐロック", body: "スタートメニューの電源ボタンや Spotlight の > lock で、すぐ画面をロックできます。離席時にどうぞ。" },
  { id: "sfx", title: "効果音", body: "通知やゲームの効果音は設定でまとめてオフにできます。静かな場所では先に切っておくと安心です。" },
  { id: "a11y", title: "アクセシビリティ", body: "文字の大きさ、動きを減らす、コントラストなどの調整は設定のアクセシビリティにあります。" },
];

const READ_KEY = "webos.hints.read.v1";
const listeners = new Set<() => void>();

export function loadReadHints(): string[] {
  try {
    const raw = localStorage.getItem(READ_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRead(ids: string[]): void {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(ids));
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}

export function markHintRead(id: string): void {
  const cur = loadReadHints();
  if (!cur.includes(id)) saveRead([...cur, id]);
}

export function resetReadHints(): void {
  saveRead([]);
}

export function useReadHints(): string[] {
  const [ids, setIds] = useState<string[]>(() => loadReadHints());
  useEffect(() => {
    const fn = () => setIds(loadReadHints());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return ids;
}

/** The card to surface today: rotate by day through the deck,
 *  preferring unread cards so the deck keeps moving. */
export function hintOfTheDay(read: string[]): HintCard {
  const day = Math.floor(Date.now() / 86400000);
  const unread = HINT_CARDS.filter((c) => !read.includes(c.id));
  const pool = unread.length > 0 ? unread : HINT_CARDS;
  return pool[day % pool.length];
}
