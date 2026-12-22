import { useEffect, useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import {
  AppHeader,
  BTN,
  BTN2,
  CARD,
  H,
  IN,
  MUTED,
  ROOT,
  useLocal,
} from "./shared";
import { APPS, appById, appTitle, genreOf, type AppDef } from "../registry";
import { useWindowManager } from "../../wm/WindowManager";
import { normalizedIncludes } from "../../lib/searchNormalize";
import {
  subscribeVault,
  vaultEnabled,
  vaultKvGet,
  vaultKvSet,
  vaultUnlocked,
} from "../../lib/dataVault";
import { VaultUnlockBanner } from "../../components/VaultUnlock";
import {
  HINT_CARDS,
  markHintRead,
  resetReadHints,
  useReadHints,
} from "../../lib/hints";
import { t } from "../../lib/i18n";

/* ================= A7: 計算の棚（入口アプリ試作） ================= */

/** Curated order for the calc shelf: the everyday calculators
 *  first; everything else in the genre is auto-merged from the
 *  registry so the shelf always covers the full genre. */
const CALC_CURATED = [
  "calculator",
  "scicalc",
  "unitconverter",
  "percent",
  "fraction",
  "roman",
  "baseconv",
  "equation",
];

/**
 * Generic genre shelf (Wave 11 W11-7 generalises the Wave 10
 * A7 calc prototype): a hand-picked "curated" head, then every
 * other app of the genre auto-merged from the registry (so the
 * shelf can never drift out of date), plus a shelf-local
 * search. The hubs themselves are registered in the genre they
 * collect and exclude themselves by id.
 */
interface HubShelfConfig {
  hubId: string;
  genre: string;
  title: string;
  sub: string;
  curated: string[];
  curatedLabel: string;
  restLabel: string;
}

function HubShelfApp(cfg: HubShelfConfig) {
  const wm = useWindowManager();
  const [query, setQuery] = useState("");
  const { curated, rest } = useMemo(() => {
    const inGenre = APPS.filter(
      (a) => genreOf(a.id) === cfg.genre && a.id !== cfg.hubId,
    );
    const byId = new Map(inGenre.map((a) => [a.id, a]));
    const curatedList = cfg.curated.map((id) => byId.get(id)).filter(
      (a): a is AppDef => !!a,
    );
    const curatedIds = new Set(curatedList.map((a) => a.id));
    const restList = inGenre.filter((a) => !curatedIds.has(a.id));
    return { curated: curatedList, rest: restList };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const matches = (a: AppDef) =>
    !query.trim() ||
    normalizedIncludes(appTitle(a), query) ||
    normalizedIncludes(a.description, query) ||
    normalizedIncludes(a.id, query);
  const open = (a: AppDef) => wm.openWindow(a.id, appTitle(a), a.icon);
  const grid = (apps: AppDef[]) => (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {apps.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => open(a)}
          className="flex items-center gap-2.5 rounded-[var(--wos-radius-lg)] bg-white p-3 text-left shadow-[var(--wos-shadow)] ring-1 ring-slate-200 transition hover:bg-slate-50 active:scale-[0.98] dark:bg-slate-800/60 dark:ring-slate-700 dark:hover:bg-slate-800"
        >
          <span aria-hidden><NamedIcon name={a.icon} size={24} /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{appTitle(a)}</span>
            <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
              {a.description}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
  const shownCurated = curated.filter(matches);
  const shownRest = rest.filter(matches);
  return (
    <div className={ROOT}>
      <AppHeader
        title={t(cfg.title)}
        sub={t(cfg.sub)}
      />
      <input
        className={IN}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("棚の中を検索")}
        aria-label={t("棚の中を検索")}
      />
      {shownCurated.length > 0 && (
        <section className="space-y-2">
          <h2 className={H}>{t(cfg.curatedLabel)}</h2>
          {grid(shownCurated)}
        </section>
      )}
      {shownRest.length > 0 && (
        <section className="space-y-2">
          <h2 className={H}>{t(cfg.restLabel)}</h2>
          {grid(shownRest)}
        </section>
      )}
      {shownCurated.length === 0 && shownRest.length === 0 && (
        <p className={MUTED}>{t("一致するアプリがありません")}</p>
      )}
    </div>
  );
}

export function HubCalcApp() {
  return (
    <HubShelfApp
      hubId="hubcalc"
      genre="calc"
      title="計算の棚"
      sub="計算まわりのアプリを集めた入口です。全体検索からも今までどおり直接開けます。"
      curated={CALC_CURATED}
      curatedLabel="よく使う計算"
      restLabel="専門の計算"
    />
  );
}

export function HubGameApp() {
  return (
    <HubShelfApp
      hubId="hubgame"
      genre="game"
      title="ゲームの棚"
      sub="ゲームを集めた入口です。全体検索からも今までどおり直接開けます。"
      curated={["minesweeper", "snake", "game2048", "memory", "breakout", "othello", "sudoku", "nonogram"]}
      curatedLabel="定番のゲーム"
      restLabel="ほかのゲーム"
    />
  );
}

export function HubLifeApp() {
  return (
    <HubShelfApp
      hubId="hublife"
      genre="life"
      title="くらしの棚"
      sub="毎日のくらしに役立つアプリを集めた入口です。全体検索からも今までどおり直接開けます。"
      curated={["todo", "weather", "habit", "cooking", "duedate", "booklog", "wareki", "fuel"]}
      curatedLabel="毎日のくらし"
      restLabel="ほかの生活アプリ"
    />
  );
}

export function HubTextApp() {
  return (
    <HubShelfApp
      hubId="hubtext"
      genre="text"
      title="テキストの棚"
      sub="文章まわりのアプリを集めた入口です。全体検索からも今までどおり直接開けます。"
      curated={["notepad", "markdown", "texttools", "diff", "zenkaku", "kana", "wordfreq", "csvjson"]}
      curatedLabel="よく使うテキスト"
      restLabel="ほかのテキストアプリ"
    />
  );
}

export function HubDevApp() {
  return (
    <HubShelfApp
      hubId="hubdev"
      genre="dev"
      title="開発の棚"
      sub="開発まわりのアプリを集めた入口です。全体検索からも今までどおり直接開けます。"
      curated={["codeeditor", "jsonformatter", "devconsole", "qrcode", "hash", "uuid", "passwordgen", "colortools", "htmlpreview"]}
      curatedLabel="よく使う開発"
      restLabel="ほかの開発アプリ"
    />
  );
}

export function HubLearnApp() {
  return (
    <HubShelfApp
      hubId="hublearn"
      genre="learn"
      title="まなびの棚"
      sub="学びまわりのアプリを集めた入口です。全体検索からも今までどおり直接開けます。"
      curated={["flashcards", "mathdrill", "kanjiquiz", "englishquiz", "periodictable", "typingtest", "capitalquiz", "prefquiz"]}
      curatedLabel="よく使うまなび"
      restLabel="ほかの学習アプリ"
    />
  );
}

/* ================= B1: セキュリティキー手帳 ================= */

interface TotpEntry {
  id: string;
  issuer: string;
  account: string;
  secret: string; // base32
  digits: number;
  period: number;
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(input: string): Uint8Array | null {
  const clean = input.toUpperCase().replace(/[\s=]/g, "");
  if (!clean || /[^A-Z2-7]/.test(clean)) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function totpCode(entry: TotpEntry, atMs: number): Promise<string> {
  const bytes = base32Decode(entry.secret);
  if (!bytes) return "------";
  const counter = Math.floor(atMs / 1000 / entry.period);
  const key = await crypto.subtle.importKey(
    "raw",
    bytes as BufferSource,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const msg = new ArrayBuffer(8);
  new DataView(msg).setBigUint64(0, BigInt(counter));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const off = sig[sig.length - 1] & 0xf;
  const binary =
    ((sig[off] & 0x7f) << 24) |
    ((sig[off + 1] & 0xff) << 16) |
    ((sig[off + 2] & 0xff) << 8) |
    (sig[off + 3] & 0xff);
  return String(binary % 10 ** entry.digits).padStart(entry.digits, "0");
}

function parseOtpauth(text: string): Omit<TotpEntry, "id"> | null {
  const m = text.trim().match(/^otpauth:\/\/totp\/([^?]+)(?:\?(.*))?$/i);
  if (!m) return null;
  const label = decodeURIComponent(m[1]);
  const params = new URLSearchParams(m[2] ?? "");
  const secret = params.get("secret") ?? "";
  if (!secret || !base32Decode(secret)) return null;
  const issuerParam = params.get("issuer") ?? "";
  let issuer = issuerParam;
  let account = label;
  const colon = label.indexOf(":");
  if (colon >= 0) {
    if (!issuer) issuer = label.slice(0, colon);
    account = label.slice(colon + 1);
  }
  const digits = Number(params.get("digits") ?? 6);
  const period = Number(params.get("period") ?? 30);
  return {
    issuer: issuer || "（発行元なし）",
    account: account || label,
    secret: secret.toUpperCase().replace(/\s/g, ""),
    digits: digits === 8 ? 8 : 6,
    period: period > 0 ? period : 30,
  };
}

export function KeywalletApp() {
  const wm = useWindowManager();
  const [vaultOn, setVaultOn] = useState(() => vaultEnabled());
  const [unlocked, setUnlocked] = useState(() => vaultUnlocked());
  const [entries, setEntries] = useState<TotpEntry[] | null>(null);
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState("");
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [remain, setRemain] = useState(30);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrHistory] = useLocal<string[]>("webos.qrscan.history", []);

  useEffect(
    () =>
      subscribeVault(() => {
        setVaultOn(vaultEnabled());
        setUnlocked(vaultUnlocked());
      }),
    [],
  );

  useEffect(() => {
    if (!vaultOn || !unlocked) {
      setEntries(null);
      return;
    }
    let alive = true;
    void vaultKvGet("keywallet.v1")
      .then((raw) => {
        if (!alive) return;
        try {
          setEntries(raw ? (JSON.parse(raw) as TotpEntry[]) : []);
        } catch {
          setEntries([]);
        }
      })
      .catch(() => {
        if (alive) setEntries([]);
      });
    return () => {
      alive = false;
    };
  }, [vaultOn, unlocked]);

  // Recompute codes every second (the gauge and the rollover both
  // ride this tick).
  useEffect(() => {
    if (!entries) return;
    let alive = true;
    const tick = () => {
      const now = Date.now();
      setRemain(30 - (Math.floor(now / 1000) % 30));
      void Promise.all(
        entries.map(async (e) => [e.id, await totpCode(e, now)] as const),
      ).then((pairs) => {
        if (alive) setCodes(Object.fromEntries(pairs));
      });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [entries]);

  const persist = (next: TotpEntry[]) => {
    setEntries(next);
    void vaultKvSet("keywallet.v1", JSON.stringify(next)).catch(() => {
      setMsg(t("保存できませんでした（ボールトが閉じています）"));
    });
  };

  const addFromText = (text: string) => {
    const parsed = parseOtpauth(text);
    if (!parsed) {
      setMsg(t("otpauth:// の文字列として読めませんでした"));
      return;
    }
    if (!entries) return;
    persist([
      ...entries,
      { ...parsed, id: `kw-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e5)}` },
    ]);
    setPaste("");
    setMsg(t("登録しました"));
  };

  const qrCandidates = qrHistory.filter((h) => h.trim().toLowerCase().startsWith("otpauth://"));

  if (!vaultOn) {
    return (
      <div className={ROOT}>
        <AppHeader title={t("セキュリティキー手帳")} sub={t("2段階認証の確認コード")} />
        <div className={CARD}>
          <p className="text-sm leading-relaxed">
            {t("確認コードの秘密の文字列は、暗号化ボールトの中だけに保存します。先に設定で「データ暗号化」を有効にしてください。")}
          </p>
          <button
            type="button"
            className={`${BTN} mt-3`}
            onClick={() => {
              const s = appById("settings");
              if (s) wm.openWindow(s.id, appTitle(s), s.icon);
            }}
          >
            {t("設定を開く")}
          </button>
        </div>
      </div>
    );
  }
  if (!unlocked) {
    return (
      <div className={ROOT}>
        <AppHeader title={t("セキュリティキー手帳")} sub={t("2段階認証の確認コード")} />
        <VaultUnlockBanner />
        <p className={MUTED}>{t("ボールトが開いている間だけ、コードを表示します。")}</p>
      </div>
    );
  }
  return (
    <div className={ROOT}>
      <AppHeader
        title={t("セキュリティキー手帳")}
        sub={t("タップでコードをコピー。秘密の文字列は暗号化ボールトの中だけにあります。")}
      />
      <div className="space-y-2">
        {(entries ?? []).map((e) => (
          <button
            key={e.id}
            type="button"
            className="block w-full rounded-[var(--wos-radius-lg)] bg-white p-3 text-left shadow-[var(--wos-shadow)] ring-1 ring-slate-200 transition active:scale-[0.99] dark:bg-slate-800/60 dark:ring-slate-700"
            onClick={() => {
              const code = codes[e.id];
              if (code) {
                void navigator.clipboard?.writeText(code).catch(() => {});
                setCopiedId(e.id);
                window.setTimeout(() => setCopiedId(null), 1500);
              }
            }}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-xs text-slate-500 dark:text-slate-400">
                {e.issuer} · {e.account}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {copiedId === e.id && (
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-300">{t("コピーしました")}</span>
                )}
                <span
                  className="text-[11px] text-rose-500 hover:text-rose-400"
                  role="button"
                  aria-label={t("削除")}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (entries) persist(entries.filter((x) => x.id !== e.id));
                  }}
                >
                  <LucideGlyph name="x" size={11} />
                </span>
              </span>
            </span>
            <span className="mt-0.5 block font-mono text-3xl font-semibold tracking-[0.2em]">
              {(codes[e.id] ?? "------").replace(/(\d{3})(\d)/, "$1 $2")}
            </span>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <span
                className="block h-full rounded-full bg-sky-500 transition-[width] duration-1000 ease-linear"
                style={{ width: `${(remain / 30) * 100}%` }}
              />
            </span>
          </button>
        ))}
        {entries !== null && entries.length === 0 && (
          <p className={MUTED}>{t("まだ登録がありません。下の欄に otpauth:// の文字列を貼り付けて登録してください。")}</p>
        )}
      </div>
      <div className={CARD}>
        <h2 className={H}>{t("新しいキーを登録")}</h2>
        <textarea
          className={`${IN} mt-2 h-20 w-full resize-y py-2 font-mono text-xs`}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="otpauth://totp/..."
          aria-label={t("otpauth URL")}
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" className={BTN} onClick={() => addFromText(paste)}>
            {t("貼り付けから登録")}
          </button>
          <button
            type="button"
            className={BTN2}
            onClick={() => {
              const s = appById("qrscan");
              if (s) wm.openWindow(s.id, appTitle(s), s.icon);
            }}
          >
            {t("QRスキャンを開く")}
          </button>
        </div>
        {qrCandidates.length > 0 && (
          <div className="mt-3">
            <p className={MUTED}>{t("QRスキャンの履歴にあった otpauth:// からも登録できます")}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {qrCandidates.slice(0, 5).map((h, i) => (
                <button key={i} type="button" className={BTN2} onClick={() => addFromText(h)}>
                  {t("履歴のキー {n}", { n: i + 1 })}
                </button>
              ))}
            </div>
          </div>
        )}
        {msg && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-300">{msg}</p>}
      </div>
    </div>
  );
}

/* ================= B10: 使い方の種 ================= */

export function HintseedApp() {
  const read = useReadHints();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const cards = HINT_CARDS.filter((c) => !unreadOnly || !read.includes(c.id));
  return (
    <div className={ROOT}>
      <AppHeader
        title={t("使い方の種")}
        sub={t("OS の小技カード集。読んだカードには印が付きます（{read}/{all} 枚）", {
          read: read.length,
          all: HINT_CARDS.length,
        })}
        actions={
          <>
            <button
              type="button"
              className={unreadOnly ? BTN : BTN2}
              onClick={() => setUnreadOnly((v) => !v)}
            >
              {t("未読だけ")}
            </button>
            <button type="button" className={BTN2} onClick={() => resetReadHints()}>
              {t("印をリセット")}
            </button>
          </>
        }
      />
      <div className="grid gap-2 sm:grid-cols-2">
        {cards.map((c) => {
          const isRead = read.includes(c.id);
          return (
            <div key={c.id} className={CARD}>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <LucideGlyph name="sprout" size={14} /> {c.title}
                {isRead && (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-300">
                    {t("読んだ")}
                  </span>
                )}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {c.body}
              </p>
              {!isRead && (
                <button
                  type="button"
                  className={`${BTN2} mt-2`}
                  onClick={() => markHintRead(c.id)}
                >
                  {t("読んだ印を付ける")}
                </button>
              )}
            </div>
          );
        })}
        {cards.length === 0 && (
          <p className={MUTED}>{t("未読のカードはもうありません。お見事です。")}</p>
        )}
      </div>
      <p className={MUTED}>
        {t("今日のカードはデスクトップのウィジェットにも出ます。新機能が増えたらカードも1枚増えます。")}
      </p>
    </div>
  );
}
