/**
 * What's New release-note DATA — the current release's notes and
 * the past-release table — split out of whatsnew.ts (2026-12-02,
 * security fix).
 *
 * WHY A SEPARATE MODULE: whatsnew.ts (the logic: flavour gating,
 * simplify/concise rewrites) ships in every flavour's shell bundle,
 * so any string literal living in it ships too. The 2026-12-02
 * audit (~/workspace/security-audit-2026-12-02.md) found the FULL
 * detailed notes readable in the public flavours' bundles even
 * after the display simplification, because the data sat in the
 * same module as the logic. Public builds now swap THIS module for
 * whatsnewData.public.ts at bundle time (vite.config.ts,
 * webosWhatsnewDataPlugin), so the detailed strings never enter a
 * public build's output at all. The main edition keeps importing
 * this real module and displays the full notes behind its gate.
 *
 * Listing and writing rules for the notes themselves live in
 * whatsnew.ts (2026-12-03 listing rule: new OS features ONLY —
 * no app additions, improvements, theme work or fixes; text at
 * feature-name level, never HOW it operates).
 */

/**
 * The current release's user-facing notes (one line each).
 * 2026-12-05 (later release): the Linux app gained multicore
 * (SMP) execution — a new OS capability, so it is announced under
 * the 2026-12-03 listing rule, at feature-name level.
 */
export const WHATS_NEW_NOTES: string[] = [
  // 2026-12-31: browser domain fallback exception, plus recent OS
  // capabilities that were missing from the notes.
  "ブラウザの接続先がブロックされても、自動で次のドメインへ切り替わるようになりました",
  "開発者モードがすべてのテーマで使えるようになりました",
  "所有者証をワンタップで出せるようになりました",
  "通知を小さな窓で確認できるようになりました",
  "アプリの評価をカードから送れるようになりました",
  // 2026-12-18 (feature batch A): routines, the window power
  // policy and Spotlight history/event search — new OS
  // capabilities, announced at feature-name level only.
  "決まった時刻や手動で、操作をまとめて実行できる「ルーチン」が付きました",
  "見えていないウィンドウを休止して、軽くできるようになりました",
  "検索で、ブラウザの履歴とカレンダーの予定も見つかるようになりました",
  // 2026-12-17: the Windows 11 Widgets board — a new OS surface
  // (announced at feature-name level only).
  "Windows 11テーマに、天気や予定をまとめて見られるウィジェットボードが付きました",
  // 2026-12-14: Ctrl+Alt+L instant lock — a new OS capability,
  // announced at feature-name level only.
  "キーボードショートカット（Ctrl+Alt+L）ですぐに画面をロックできるようになりました",
  // 2026-12-13 (Wave 2.6): the ad-gate supporter rewards — a new
  // OS mechanism (announced at feature-name level only).
  "広告を見て開発を応援すると、お礼のプレゼントが届くようになりました",
  // 2026-12-13 (Wave 9): startup apps and mounted local
  // folders reachable from other apps — new OS capabilities.
  "起動時に自動で開くアプリを設定できるようになりました",
  "パソコンのフォルダを、ファイル・コード・画像・メモなど他のアプリからも開けるようになりました",
  // 2026-12-13 (Wave 8): workspace restore, live wallpapers,
  // quick start and the share sheet — new OS capabilities.
  "開いていたウィンドウの配置を、次に開いたとき復元できるようになりました",
  "動くライブ壁紙が付きました",
  "初回セットアップを「すぐ試す」で一気に進められるようになりました",
  "アプリの内容を他のアプリへ送れる共有シートが付きました",
  // 2026-12-13 (Wave 7): guest mode and deep links — new OS
  // capabilities.
  "ゲストモードが付きました（データを残さずに一時的に使えます）",
  "リンクにテーマとアプリを指定して、その状態で直接開けるようになりました",
  // 2026-12-13 (Wave 6): system sound effects and mission-control
  // overview for every theme — new OS capabilities.
  "システム効果音が付きました（起動・通知・ゴミ箱などの音をWeb Audioで合成）",
  "開いているウィンドウを一覧で見渡せるミッションコントロールが全テーマで使えるようになりました",
  // 2026-12-13 (Wave 5): window pinning, mode presets, cross-app
  // drag & drop and scheduled notifications — new OS capabilities.
  "ウィンドウを常に最前面にピン留めできるようになりました",
  "勉強・開発・エンタメなどのモード（壁紙・テーマ・アプリの組）を一発で切り替えられるようになりました",
  "ファイルマネージャーのファイルを、対応アプリのウィンドウへドラッグ＆ドロップで開けるようになりました",
  "通知センターで、時刻を指定して通知を予約できるようになりました",
  // 2026-12-13 (Wave 4): on-device LLM chat over WebGPU — a new OS
  // capability (models are fetched once, then run fully offline).
  "オフラインAIが付きました（WebGPUで端末の中だけでAIチャットが動きます）",
  // 2026-12-13 (Wave 4): peer-to-peer file/text transfer between
  // devices over WebRTC — a new OS capability.
  "端末同士で直接ファイルやテキストを送り合えるようになりました（AirDrop）",
  // 2026-12-13: Wayland apps render as windows inside the Linux
  // screen (wland) — a new OS capability.
  "Linux のアプリを、デスクトップ画面の中にウィンドウとして開けるようになりました",
  // 2026-12-13: mini player for music / timers — a new OS capability.
  "音楽やタイマーの再生中に、小さな操作バー（ミニプレイヤー）が常駐するようになりました",
  // 2026-12-13: screensaver — a new OS capability.
  "スクリーンセーバーが付きました（放置するとロゴや星空や時計が流れます）",
  // 2026-12-13: safe mode escape hatch — a new OS capability.
  "起動に困ったときのセーフモード（?safe=1）が付きました",
  "Linux がマルチコア（最大4コア）で動くようになりました",
  // 2026-12-08: a Wisp-independent second communication path for
  // the browser — a new OS capability, announced at feature-name
  // level under the same listing rule.
  "ブラウザに、Wisp とは別の通信経路（リレー経路）が増えました",
  // 2026-12-08: Android apps (APK) can now run — a new OS
  // capability, announced at feature-name level under the same
  // listing rule.
  "Android アプリ（APK）を実行できるようになりました",
  // 2026-12-10: accessibility settings — a new OS capability,
  // announced at feature-name level under the same listing rule.
  "アクセシビリティ設定が使えるようになりました",
  // 2026-12-10: feedback image attachment — a new OS capability,
  // announced at feature-name level under the same listing rule.
  "フィードバックに画像を添付できるようになりました",
  // 2026-12-12: browser split view (tab split) — a new OS
  // capability, announced at feature-name level under the same
  // listing rule.
  "ブラウザで2つのタブを左右に並べて表示できるタブ分割に対応しました",
  // 2026-12-12 (Wave 3): Spotlight search — a new OS capability,
  // announced at feature-name level under the same listing rule.
  // 2026-12-13: Web Push notifications — a new OS capability,
  // announced at feature-name level under the same listing rule.
  "ブラウザの通知でお知らせを受け取れるようになりました",
  "Spotlight 検索（Ctrl+K）が使えるようになりました",
  // 2026-12-12 (Wave 3): desktop widgets — a new OS capability,
  // announced at feature-name level under the same listing rule.
  "デスクトップにウィジェットを置けるようになりました",
  // 2026-12-12 (Wave 3): virtual desks generalized to every
  // theme — a new OS capability for non-Chromebook shells,
  // announced at feature-name level under the same listing rule.
  "仮想デスクトップがすべてのテーマで使えるようになりました",
  // 2026-12-12 (Wave 3): clipboard history panel (Alt+V) — a new
  // OS capability, announced at feature-name level under the
  // same listing rule.
  "クリップボード履歴パネル（Alt+V）が使えるようになりました",
];

/**
 * Past releases, held to the 2026-12-03 listing rule (new OS
 * features only). The table began on 2026-12-02 as a concise
 * rewrite of ALL past notes (owner instruction: apply the
 * simplification to every past release, not just the current
 * one); on 2026-12-03 it was re-inventoried under the new
 * listing rule and every app-addition / improvement / theme /
 * fix note was removed, leaving only entries that announce a
 * new OS mechanism or capability. Manifest history on a device
 * keeps the last few builds, and their whatsnew entries were
 * written before these rules existed — the 2026-12-01 release
 * alone accumulated 400+ detailed notes. Those stored entries
 * cannot be edited retroactively at the source, so
 * lib/appUpdates rewrites any past entry from this table (keyed
 * by release label) at history read and at manifest intake, on
 * EVERY flavor: on public flavors the generic line already
 * covers them, and on the main edition — which has no display
 * sanitisation — this table is what makes stored history
 * converge to the registered text. The stored localStorage copy
 * converges too, the next time a new build's intake persists
 * the (already rewritten) history.
 */
export const WHATS_NEW_PAST: Readonly<Record<string, string[]>> = {
  "2026-11-28": [
    "全アプリの6言語対応を行いました。",
  ],
  "2026-11-30": [
    "画面ロックとアカウント同期に対応しました。",
  ],
  "2026-12-01": [
    "オフラインで使えるようになりました。",
  ],
  "2026-12-02": [
    "Chromebookモードを追加しました。",
  ],
  // The 2026-12-03 release shipped an earlier build whose notes
  // were all app additions / improvements; under the listing
  // rule none of them qualify. Registered empty in advance so
  // that, at the next label rollover, device-stored copies of
  // that build converge to no announcement instead of falling
  // back to the generic line. (Inert while 2026-12-03 is the
  // current release: conciseWhatsNew passes the current label
  // through before consulting this table.)
  "2026-12-03": [],
  // Same treatment for 2026-12-04 (app additions / improvements
  // only, nothing qualifies under the listing rule). Registered
  // in advance, inert while 2026-12-04 is the current release.
  "2026-12-04": [],
  // Same treatment for 2026-12-05 (app additions / improvements
  // only, nothing qualifies under the listing rule). Registered
  // in advance, inert while 2026-12-05 is the current release.
  "2026-12-05": [],
};
