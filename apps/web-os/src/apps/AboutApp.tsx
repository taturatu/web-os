import { useEffect, useState } from "react";
import { getWispUrl } from "../lib/wisp";
import { withBase } from "../lib/base";
import { useDevMode } from "../lib/devMode";
import { APPS, GENRES, genreDef, genreOf } from "./registry";

import { t } from "../lib/i18n";
import "./i18n/AboutApp";
import { showFakeCrash } from "../components/FakeCrash";
import { I18nText } from "../components/I18nText";
type BuildInfo = { buildId: string; builtAt: string } | null;

/**
 * About (1.1, 2026-11-26): rewritten in Japanese against the current
 * system — the app count comes from the live registry and the build
 * from /app-manifest.json, so this page cannot drift out of date the
 * way the old static English text did.
 */
function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const CHECK_ITEMS: { id: string; label: string }[] = [
  { id: "reload", label: "ページを再読み込みした" },
  { id: "online", label: "オンラインになっているか確認した" },
  { id: "flavor", label: "開いている入口（メイン版／通常版／CF版など）を確認した" },
  { id: "storage", label: "ブラウザの空き容量を確認した" },
  { id: "feedback", label: "フィードバックに症状を書いた" },
];

/** The two ticking time chips, split out of AboutPlusPanel: the
 * 1-second clock used to re-render the whole panel (including the
 * snapshot's JSON.stringify) every second. Now only this small
 * component re-renders on the tick. */
function TimeChips() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const chip = "rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200";
  return (
    <>
      <span className={chip}>{t("現在時刻")} {new Date(now).toLocaleTimeString("ja-JP")}</span>
      <span className={chip}>{t("起動から {sec} 秒", { sec: Math.floor(performance.now() / 1000) })}</span>
    </>
  );
}

/** B09: About utility panel — environment snapshot, app catalogue
 * search/statistics, storage estimate, troubleshooting checklist and
 * a persistent memo. New keys only: webos.about.* */
function AboutPlusPanel() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [online, setOnline] = useState(() => navigator.onLine);
  const [storage, setStorage] = useState<string>("");
  const [query, setQuery] = useState("");
  const [checks, setChecks] = useState<Record<string, boolean>>(() => loadJson("webos.about.checklist", {}));
  const [notes, setNotes] = useState(() => { try { return localStorage.getItem("webos.about.notes") ?? ""; } catch { return ""; } });
  const [build2, setBuild2] = useState<string>("");
  const [msg, setMsg] = useState("");
  const [memoMsg, setMemoMsg] = useState("");

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    const onOnline = () => setOnline(navigator.onLine);
    window.addEventListener("resize", onResize);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOnline);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOnline);
    };
  }, []);

  const navExtra = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { effectiveType?: string; downlink?: number };
  };
  const snapshot = {
    apps: APPS.length,
    lang: navigator.language,
    langs: navigator.languages.join(", "),
    cores: navigator.hardwareConcurrency ?? null,
    deviceMemoryGB: navExtra.deviceMemory ?? null,
    screen: `${size.w}x${size.h}`,
    devicePixelRatio: window.devicePixelRatio,
    online,
    connectionType: navExtra.connection?.effectiveType ?? null,
    downlinkMbps: navExtra.connection?.downlink ?? null,
    touchPoints: navigator.maxTouchPoints,
    colorScheme:
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
    crossOriginIsolated: typeof crossOriginIsolated !== "undefined" ? crossOriginIsolated : null,
    uptimeSec: Math.floor(performance.now() / 1000),
    startedAt: new Date(performance.timeOrigin).toLocaleString("ja-JP"),
    ua: navigator.userAgent,
  };
  const snapshotText = JSON.stringify(snapshot, null, 2);

  const measureStorage = async () => {
    try {
      const est = await navigator.storage.estimate();
      const used = est.usage ?? 0;
      const quota = est.quota ?? 0;
      setStorage(
        quota > 0
          ? t("使用量 {used} MB / 上限 {quota} MB（{pct}%）", { used: (used / 1048576).toFixed(1), quota: (quota / 1048576).toFixed(0), pct: ((used / quota) * 100).toFixed(1) })
          : t("使用量 {used} MB", { used: (used / 1048576).toFixed(1) }),
      );
    } catch {
      setStorage(t("このブラウザでは容量を取得できませんでした"));
    }
  };

  const refetchBuild = async () => {
    try {
      const r = await fetch(withBase("/app-manifest.json"), { cache: "no-store" });
      const m = (await r.json()) as { buildId?: string; builtAt?: string };
      setBuild2(`${m.buildId ?? ""} / ${m.builtAt ? new Date(m.builtAt).toLocaleString("ja-JP") : ""}`);
    } catch {
      setBuild2(t("取得に失敗しました"));
    }
  };

  const download = (name: string, content: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const found = query.trim()
    ? APPS.filter((a) => a.id.toLowerCase().includes(query.toLowerCase()) || a.title.includes(query)).slice(0, 30)
    : [];
  const genreCounts = GENRES.map((g) => ({ def: g, n: APPS.filter((a) => genreOf(a.id) === g.id).length })).filter((x) => x.n > 0);
  const doneCount = CHECK_ITEMS.filter((c) => checks[c.id]).length;

  // One support-ready bundle: build + environment + storage +
  // checklist progress (memo body is deliberately not included).
  const copyDiagnostics = () => {
    const text = [
      "Web OS 診断情報",
      `日時: ${new Date().toLocaleString("ja-JP")}`,
      `ビルド: ${build2 || t("未取得")}`,
      `ストレージ: ${storage || t("未測定")}`,
      `チェックリスト: ${doneCount}/${CHECK_ITEMS.length}`,
      "",
      snapshotText,
    ].join("\n");
    void navigator.clipboard?.writeText(text);
    setMsg(t("診断情報をコピーしました"));
  };

  const resetChecks = () => {
    setChecks({});
    try { localStorage.setItem("webos.about.checklist", "{}"); } catch { /* ignore */ }
  };

  const chip = "rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200";
  const btn = "rounded-full bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500";
  const btn2 = "rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-white/20";

  return (
    <section className="mt-5 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
      <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">{<I18nText jp={"この端末と Web OS の詳細"} />}</h2>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className={chip}>{t("アプリ {count} 本", { count: APPS.length })}</span>
        <span className={chip}>{online ? t("オンライン") : t("オフライン")}</span>
        <span className={chip}>{size.w} x {size.h}</span>
        <TimeChips />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl bg-black/20 p-3">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("環境スナップショット")}</h3>
          <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{snapshotText}</pre>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className={btn} onClick={() => { void navigator.clipboard?.writeText(snapshotText); setMsg(t("スナップショットをコピーしました")); }}>{t("コピー")}</button>
            <button type="button" className={btn2} onClick={copyDiagnostics}>{t("診断情報をコピー")}</button>
            <button type="button" className={btn2} onClick={() => download("webos-about-snapshot.json", snapshotText)}>{t("JSONで保存")}</button>
            <button type="button" className={btn2} onClick={() => void refetchBuild()}>{t("ビルド情報を再取得")}</button>
            <button type="button" className={btn2} onClick={() => window.location.reload()}>{t("再読み込み")}</button>
          </div>
          {build2 && <p className="mt-2 break-all text-[11px] text-slate-500 dark:text-slate-400">{build2}</p>}
          {msg && <p className="mt-1 text-[11px] text-emerald-300">{msg}</p>}
        </div>

        <div className="rounded-xl bg-black/20 p-3">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("ストレージ使用量（実測）")}</h3>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{storage || t("まだ測っていません")}</p>
          <button type="button" className={`${btn} mt-2`} onClick={() => void measureStorage()}>{t("容量を測る")}</button>
          <h3 className="mt-4 text-xs font-bold text-slate-600 dark:text-slate-300">{t("ジャンル別アプリ数")}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {genreCounts.map((x) => (
              <span key={x.def.id} className={chip}>{t(genreDef(x.def.id).label)}: {x.n}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-black/20 p-3">
        <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("アプリを探す")}</h3>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("アプリ名やIDの一部を入力")}
          className="mt-2 w-full rounded-lg bg-white/10 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 outline-none placeholder:text-slate-500 focus:ring-2 focus:ring-sky-500"
        />
        {query.trim() && (
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            {found.length > 0
              ? found.map((a) => `${a.title}（${a.id}）`).join("、")
              : t("見つかりませんでした")}
          </p>
        )}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl bg-black/20 p-3">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("困ったときのチェックリスト")}（{doneCount}/{CHECK_ITEMS.length}）</h3>
          <div className="mt-2 space-y-1.5">
            {CHECK_ITEMS.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-sky-500"
                  checked={!!checks[c.id]}
                  onChange={(e) => {
                    const next = { ...checks, [c.id]: e.target.checked };
                    setChecks(next);
                    try { localStorage.setItem("webos.about.checklist", JSON.stringify(next)); } catch { /* ignore */ }
                  }}
                />
                {t(c.label)}
              </label>
            ))}
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${(doneCount / CHECK_ITEMS.length) * 100}%` }} />
          </div>
          <button type="button" className={`${btn2} mt-2`} disabled={doneCount === 0} onClick={resetChecks}>{t("チェックを全部外す")}</button>
        </div>
        <div className="rounded-xl bg-black/20 p-3">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{t("メモ（この端末に保存）")}</h3>
          <textarea
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              try { localStorage.setItem("webos.about.notes", e.target.value); } catch { /* ignore */ }
            }}
            rows={5}
            placeholder={t("気づいたことや環境のメモを書けます")}
            className="mt-2 w-full resize-y rounded-lg bg-white/10 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 outline-none placeholder:text-slate-500 focus:ring-2 focus:ring-sky-500"
          />
          <p className="mt-1 text-[11px] text-slate-500">{notes.length} {t("文字")}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              className={btn2}
              disabled={!notes}
              onClick={() => { void navigator.clipboard?.writeText(notes); setMemoMsg(t("メモをコピーしました")); }}
            >
              {t("メモをコピー")}
            </button>
            <button
              type="button"
              className={btn2}
              disabled={!notes}
              onClick={() => {
                setNotes("");
                setMemoMsg("");
                try { localStorage.removeItem("webos.about.notes"); } catch { /* ignore */ }
              }}
            >
              {t("メモを消す")}
            </button>
          </div>
          {memoMsg && <p className="mt-1 text-[11px] text-emerald-300">{memoMsg}</p>}
        </div>
      </div>
    </section>
  );
}

// i18n census registration for dynamically looked-up checklist labels.
const ABOUT_I18N_KEYS = [t("ページを再読み込みした"), t("オンラインになっているか確認した"), t("開いている入口（メイン版／通常版／CF版など）を確認した"), t("ブラウザの空き容量を確認した"), t("フィードバックに症状を書いた")];
void ABOUT_I18N_KEYS;

export default function AboutApp() {
  const dev = useDevMode();
  const [build, setBuild] = useState<BuildInfo>(null);
  // Wave 8 easter egg: five quick clicks on the build line show
  // the fake crash screen (components/FakeCrash). Clicks older
  // than 2 s fall out of the streak.
  const [buildClicks, setBuildClicks] = useState<number[]>([]);
  const onBuildClick = () => {
    const now = Date.now();
    const streak = [...buildClicks.filter((at) => now - at < 2000), now];
    if (streak.length >= 5) {
      setBuildClicks([]);
      showFakeCrash();
    } else {
      setBuildClicks(streak);
    }
  };
  useEffect(() => {
    let dead = false;
    fetch(withBase("/app-manifest.json"), { cache: "no-store" })
      .then((r) => r.json())
      .then((m: { buildId?: string; builtAt?: string }) => {
        if (!dead) setBuild({ buildId: m.buildId ?? "", builtAt: m.builtAt ?? "" });
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-900 p-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
      <div className="mb-4 rounded-2xl bg-gradient-to-br from-sky-600/30 via-slate-800 to-violet-600/20 p-4 ring-1 ring-white/10">
        <h1 className="text-xl font-bold">{<I18nText jp={"Web OS について"} />}</h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t("概要・対応サービス・更新の仕組みと、この端末の詳細情報をまとめています。")}</p>
      </div>
      <p className="mb-3">
        {t("ブラウザの中だけで動くデスクトップ環境です。アプリは全部で")}{" "}
        <strong>{APPS.length} {t("本")}</strong>{t("。Cloudflare の無料枠で配信されています （メイン版・通常版・CF版・Lite版など複数の入口があります）。")}</p>

      <h2 className="mb-1 mt-4 font-bold text-slate-800 dark:text-slate-100">{t("本物のサービスにつながるアプリ")}</h2>
      <ul className="mb-3 list-disc space-y-1 pl-5">
        <li>{dev ? t("Wikipedia（公式APIで検索・閲覧）、Bluesky、為替（実レート）") : t("Wikipedia（検索・閲覧）、Bluesky、為替（実レート）")}</li>
        <li>{t("TikTok / Instagram（ログインなしで公開コンテンツを視聴）")}</li>
        <li>{t("翻訳（音声入力のリアルタイム翻訳つき）、フォト（実写真）、音楽（Audius の実音源）")}</li>
        <li>{t("GitHub、天気、ニュース ほか")}</li>
      </ul>

      <h2 className="mb-1 mt-4 font-bold text-slate-800 dark:text-slate-100">{t("ブラウザと通信")}</h2>
      <ul className="mb-3 list-disc space-y-1 pl-5">
        <li>
          {dev
            ? t("Web ブラウザはプロキシ経由で通常は開けないサイトも表示します。エンジンは自動選択が基本で、 手動で選ぶとそのエンジンに固定されます。")
            : t("Web ブラウザは通常は開けないサイトも表示します。")}</li>
        <li>{t("ダウンロードは保存先フォルダへ直接書き込む方式で、大きなファイルでも保存できます。")}</li>
        <li>{t("Linux（本物の Linux を WebAssembly で動かす unkernel）と Android（wasmdroid）もこの中で動きます。")}</li>
      </ul>

      <h2 className="mb-1 mt-4 font-bold text-slate-800 dark:text-slate-100">{t("更新の仕組み")}</h2>
      <ul className="mb-3 list-disc space-y-1 pl-5">
        <li>{t("OS の更新は裏で静かに当たり、次回起動時に反映されます（通知で邪魔しません）。")}</li>
        <li>{t("アプリはアプリストアから更新する方式で、アプリごとに自動／手動を選べます。")}</li>
        <li>{t("オフラインでも起動でき、オンラインに戻ると必要なデータを自動で取り直します。")}</li>
        <li>{t("設定やファイルの一部はこのブラウザ内に保存され、次回も続きから使えます。")}</li>
      </ul>

      <h2 className="mb-1 mt-4 font-bold text-slate-800 dark:text-slate-100">{t("困ったときは")}</h2>
      <p className="mb-3">
        {t("「フィードバック」アプリから改善点を送れます。送られた内容は定期的に確認して直しています。")}</p>

      <AboutPlusPanel />

      <div className="mt-4 space-y-1 border-t border-white/10 pt-3 text-xs text-slate-500 dark:text-slate-400">
        <p onClick={onBuildClick} className="select-none">
          {t("ビルド:")}<code className="break-all">{build ? build.buildId : t("取得中…")}</code>
          {build?.builtAt &&
            `（${new Date(build.builtAt).toLocaleString("ja-JP")}）`}
        </p>
        {dev && (
          <>
            <p>
              {t("Wisp 接続先:")}<code className="break-all">{getWispUrl()}</code>
            </p>
            <p>
              {t("クロスオリジン分離:")}{" "}
              {typeof crossOriginIsolated !== "undefined" && crossOriginIsolated
                ? t("有効（crossOriginIsolated）")
                : t("無効")}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
