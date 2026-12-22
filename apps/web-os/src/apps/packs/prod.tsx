import { useRef, useState } from "react";
import { LucideGlyph } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal, AppHeader, Tabs, Switch, SEL } from "./shared";
import { saveBlob } from "../../lib/download";
import { usePhoneLayout } from "../../lib/phoneLayout";

import { t } from "../../lib/i18n";
import "../i18n/pack-prod";
import { I18nText } from "../../components/I18nText";
function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/* ================= 連絡先 ================= */

interface Contact {
  id: string;
  name: string;
  kana: string;
  phone: string;
  email: string;
  memo: string;
  favorite?: boolean;
  group?: string;
  birthday?: string;
  lastUsedAt?: number;
  createdAt?: number;
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function ContactsApp() {
  const [contacts, setContacts] = useLocal<Contact[]>("webos.contacts", []);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [fName, setFName] = useState("");
  const [fKana, setFKana] = useState("");
  const [fPhone, setFPhone] = useState("");
  const [fEmail, setFEmail] = useState("");
  const [fMemo, setFMemo] = useState("");
  const [fGroup, setFGroup] = useState("");
  const [fBirthday, setFBirthday] = useState("");
  const [fFavorite, setFFavorite] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [favOnly, setFavOnly] = useState(false);
  const [dupOnly, setDupOnly] = useState(false);
  const [groupFilter, setGroupFilter] = useState("all");
  const [sortMode, setSortMode] = useState<"kana" | "recent" | "created" | "birthday">("kana");
  const importRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  const CARD = "rounded-xl bg-slate-100 dark:bg-slate-800/60 p-3";

  const formatPhone = (raw: string): string => {
    const d = raw.replace(/[^\d]/g, "");
    if (/^0[789]0\d{8}$/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
    if (/^0\d{9}$/.test(d)) return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`;
    if (/^0\d{8}$/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
    return raw;
  };

  const birthdayMonth = (b?: string): number => {
    if (!b) return 0;
    const p = b.split("-").map(Number);
    return p.length === 3 ? p[1] || 0 : p[0] || 0;
  };
  const birthdayDay = (b?: string): number => {
    if (!b) return 0;
    const p = b.split("-").map(Number);
    return p.length === 3 ? p[2] || 0 : p[1] || 0;
  };

  const thisMonth = new Date().getMonth() + 1;
  const monthBirthdays = contacts.filter((c) => birthdayMonth(c.birthday) === thisMonth);
  const groupNames = [...new Set(contacts.map((c) => c.group?.trim()).filter(Boolean))] as string[];
  const favCount = contacts.filter((c) => c.favorite).length;

  const dupIds = new Set<string>();
  {
    const seen = new Map<string, string>();
    for (const c of contacts) {
      const keys: string[] = [];
      const ph = c.phone.replace(/[^\d]/g, "");
      if (ph) keys.push("p:" + ph);
      if (c.email.trim()) keys.push("e:" + c.email.trim().toLowerCase());
      for (const k of keys) {
        const prev = seen.get(k);
        if (prev) { dupIds.add(prev); dupIds.add(c.id); } else seen.set(k, c.id);
      }
    }
  }

  // 次の誕生日までの日数（誕生日未登録は最後尾に回すため Infinity）
  const daysToBirthday = (b?: string): number => {
    const m = birthdayMonth(b);
    const d = birthdayDay(b);
    if (!m || !d) return Number.POSITIVE_INFINITY;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let next = new Date(now.getFullYear(), m - 1, d);
    if (next.getTime() < today.getTime()) next = new Date(now.getFullYear() + 1, m - 1, d);
    return Math.round((next.getTime() - today.getTime()) / 86400000);
  };

  const filtered = contacts.filter((c) => {
    if (favOnly && !c.favorite) return false;
    if (dupOnly && !dupIds.has(c.id)) return false;
    if (groupFilter !== "all" && (c.group?.trim() || "") !== groupFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.kana.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.memo.toLowerCase().includes(q) ||
      (c.group ?? "").toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sortMode === "recent") return (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0);
    if (sortMode === "created") return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    if (sortMode === "birthday") {
      const diff = daysToBirthday(a.birthday) - daysToBirthday(b.birthday);
      if (diff !== 0) return diff;
    }
    return (a.kana || a.name).localeCompare(b.kana || b.name, "ja");
  });

  const rowOf = (c: Contact): string => {
    const ch = (c.kana || c.name).charAt(0);
    const rows: [string, string][] = [
      ["あ行", "あいうえお"],
      ["か行", "かきくけこがぎぐげご"],
      ["さ行", "さしすせそざじずぜぞ"],
      ["た行", "たちつてとだぢづでど"],
      ["な行", "なにぬねの"],
      ["は行", "はひふへほばびぶべぼぱぴぷぺぽ"],
      ["ま行", "まみむめも"],
      ["や行", "やゆよ"],
      ["ら行", "らりるれろ"],
      ["わ行", "わをん"],
    ];
    for (const [label, chars] of rows) if (chars.includes(ch)) return label;
    return t("その他");
  };
  const rowOrder = ["あ行", "か行", "さ行", "た行", "な行", "は行", "ま行", "や行", "ら行", "わ行", t("その他")];

  const startEdit = (c: Contact | null) => {
    setEditId(c ? c.id : "new");
    setFName(c?.name ?? "");
    setFKana(c?.kana ?? "");
    setFPhone(c?.phone ?? "");
    setFEmail(c?.email ?? "");
    setFMemo(c?.memo ?? "");
    setFGroup(c?.group ?? "");
    setFBirthday(c?.birthday ?? "");
    setFFavorite(c?.favorite ?? false);
    setError(null);
  };

  const save = () => {
    if (!fName.trim()) {
      setError(t("名前を入力してください"));
      return;
    }
    const base: Contact = {
      id: editId && editId !== "new" ? editId : newId("c"),
      name: fName.trim(),
      kana: fKana.trim(),
      phone: fPhone.trim(),
      email: fEmail.trim(),
      memo: fMemo.trim(),
      group: fGroup.trim(),
      birthday: fBirthday,
      favorite: fFavorite,
    };
    setContacts((prev) =>
      editId && editId !== "new"
        ? prev.map((c) => (c.id === base.id ? { ...c, ...base } : c))
        : [...prev, { ...base, createdAt: Date.now() }],
    );
    setEditId(null);
    setError(null);
    setNotice(t("保存しました"));
  };

  const remove = (id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
    setConfirmDeleteId(null);
    setNotice(t("削除しました"));
  };

  const toggleFav = (id: string) =>
    setContacts((prev) => prev.map((c) => (c.id === id ? { ...c, favorite: !c.favorite } : c)));

  const markUsed = (id: string) => {
    setContacts((prev) => prev.map((c) => (c.id === id ? { ...c, lastUsedAt: Date.now() } : c)));
    setNotice(t("連絡済みにしました"));
  };

  const duplicateContact = (c: Contact) => {
    setContacts((prev) => [...prev, { ...c, id: newId("c"), name: `${c.name} ${t("（コピー）")}`, createdAt: Date.now() }]);
    setNotice(t("複製しました"));
  };

  const copyContact = async (c: Contact) => {
    const lines = [
      c.name,
      c.kana ? `${t("かな")}: ${c.kana}` : "",
      c.phone ? `${t("電話番号")}: ${formatPhone(c.phone)}` : "",
      c.email ? `${t("メール")}: ${c.email}` : "",
      c.group ? `${t("グループ")}: ${c.group}` : "",
      c.birthday ? `${t("誕生日")}: ${birthdayMonth(c.birthday)}/${birthdayDay(c.birthday)}` : "",
      c.memo ? `${t("メモ")}: ${c.memo}` : "",
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setError(null);
      setNotice(t("連絡先をコピーしました"));
    } catch {
      setError(t("コピーに失敗しました"));
    }
  };

  const exportVcf = () => {
    const text = contacts
      .map((c) =>
        [
          "BEGIN:VCARD",
          "VERSION:3.0",
          `FN:${c.name}`,
          c.kana ? `X-PHONETIC-LAST-NAME:${c.kana}` : "",
          c.phone ? `TEL:${c.phone}` : "",
          c.email ? `EMAIL:${c.email}` : "",
          c.birthday && /^\d{4}-\d{2}-\d{2}$/.test(c.birthday) ? `BDAY:${c.birthday}` : "",
          c.group ? `CATEGORIES:${c.group}` : "",
          c.memo ? `NOTE:${c.memo}` : "",
          "END:VCARD",
        ]
          .filter(Boolean)
          .join("\r\n"),
      )
      .join("\r\n");
    saveBlob(new Blob([text], { type: "text/vcard;charset=utf-8" }), "contacts.vcf");
    setNotice(t("{count} 件を contacts.vcf にエクスポートしました", { count: contacts.length }));
  };

  const importVcf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const text = await f.text();
      const cards = text.split(/BEGIN:VCARD/i).slice(1);
      const added: Contact[] = [];
      for (const card of cards) {
        const get = (key: string) => {
          const m = new RegExp(`^${key}[^:]*:(.*)$`, "mi").exec(card);
          return m ? m[1].trim() : "";
        };
        const name = get("FN");
        if (!name) continue;
        const bdayRaw = get("BDAY");
        const bdayDigits = bdayRaw.replace(/[^\d]/g, "");
        const birthday = /^\d{4}-\d{2}-\d{2}$/.test(bdayRaw)
          ? bdayRaw
          : bdayDigits.length === 8
            ? `${bdayDigits.slice(0, 4)}-${bdayDigits.slice(4, 6)}-${bdayDigits.slice(6)}`
            : "";
        added.push({
          id: newId("c"),
          name,
          kana: get("X-PHONETIC-LAST-NAME"),
          phone: get("TEL"),
          email: get("EMAIL"),
          memo: get("NOTE"),
          group: get("CATEGORIES").split(",")[0]?.trim() ?? "",
          birthday,
          createdAt: Date.now(),
        });
      }
      if (added.length === 0) {
        setError(t("インポートできる連絡先が見つかりませんでした（FN のあるカードが必要です）"));
        return;
      }
      setContacts((prev) => [...prev, ...added]);
      setError(null);
      setNotice(t("{count} 件をインポートしました", { count: added.length }));
    } catch (err) {
      setError(t("インポートに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const csvEsc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const exportCsv = () => {
    const head = "name,kana,phone,email,memo,group,birthday,favorite";
    const lines = contacts.map((c) =>
      [c.name, c.kana, c.phone, c.email, c.memo, c.group ?? "", c.birthday ?? "", c.favorite ? "1" : "0"].map(csvEsc).join(","),
    );
    saveBlob(new Blob([[head, ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" }), "contacts.csv");
    setNotice(t("{count} 件を contacts.csv にエクスポートしました", { count: contacts.length }));
  };

  const parseCsv = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [], field = "", inQ = false;
    const src = text.replace(/\r\n/g, "\n");
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQ) {
        if (ch === '"') {
          if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false;
        } else field += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n") { row.push(field); field = ""; rows.push(row); row = []; }
      else field += ch;
    }
    row.push(field);
    rows.push(row);
    return rows.filter((r) => r.some((v) => v.trim() !== ""));
  };

  const importCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const rows = parseCsv(await f.text());
      if (rows.length === 0) throw new Error("empty");
      const head = rows[0].map((h) => h.trim().toLowerCase());
      const hasHead = head.includes("name");
      const idx = (key: string, pos: number) => (hasHead ? head.indexOf(key) : pos);
      const body = hasHead ? rows.slice(1) : rows;
      const added: Contact[] = [];
      for (const r of body) {
        const name = (r[idx("name", 0)] ?? "").trim();
        if (!name) continue;
        added.push({
          id: newId("c"),
          name,
          kana: (r[idx("kana", 1)] ?? "").trim(),
          phone: (r[idx("phone", 2)] ?? "").trim(),
          email: (r[idx("email", 3)] ?? "").trim(),
          memo: (r[idx("memo", 4)] ?? "").trim(),
          group: (r[idx("group", 5)] ?? "").trim(),
          birthday: (r[idx("birthday", 6)] ?? "").trim(),
          favorite: (r[idx("favorite", 7)] ?? "").trim() === "1",
          createdAt: Date.now(),
        });
      }
      if (added.length === 0) {
        setError(t("インポートできる連絡先が見つかりませんでした（FN のあるカードが必要です）"));
        return;
      }
      setContacts((prev) => [...prev, ...added]);
      setError(null);
      setNotice(t("{count} 件をインポートしました", { count: added.length }));
    } catch (err) {
      setError(t("インポートに失敗しました: {msg}", { msg: errMsg(err) }));
    }
  };

  const renderRow = (c: Contact) => (
    <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-900/50 px-2 py-2 text-sm">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-700 text-sm font-bold text-white">
        {(c.name || "?").charAt(0)}
      </span>
      <div className="min-w-0 flex-1">
        <span className="font-medium">{c.name}</span>
        {c.favorite && <span className="ml-1 text-amber-300"><LucideGlyph name="star" size={11} /></span>}
        {c.kana && <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">（{c.kana}）</span>}
        {c.group && <span className="ml-2 rounded bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200">{c.group}</span>}
        {dupIds.has(c.id) && <span className="ml-2 rounded bg-red-900/70 px-1.5 py-0.5 text-[11px] text-red-200">{t("重複かも")}</span>}
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {c.phone && (
            <a className="mr-2 text-sky-300 underline" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>
              📞 {formatPhone(c.phone)}
            </a>
          )}
          {c.email && (
            <a className="mr-2 text-sky-300 underline" href={`mailto:${c.email}`}>
              <LucideGlyph name="mail" size={12} /> {c.email}
            </a>
          )}
          {c.birthday && <span className="mr-2"><LucideGlyph name="cake" size={12} /> {birthdayMonth(c.birthday)}/{birthdayDay(c.birthday)}</span>}
          {sortMode === "birthday" && c.birthday && (
            <span className="mr-2 text-amber-300">
              {daysToBirthday(c.birthday) === 0 ? t("今日") : t("あと {count} 日", { count: daysToBirthday(c.birthday) })}
            </span>
          )}
          {c.memo && <span><LucideGlyph name="notebook-pen" size={12} /> {c.memo}</span>}
        </div>
      </div>
      <button className={BTN2} onClick={() => toggleFav(c.id)} aria-label={t("お気に入り")}>
        {<LucideGlyph name="star" size={14} color={(c.favorite) ? "#f59e0b" : "#cbd5e1"} />}
      </button>
      <button className={BTN2} onClick={() => markUsed(c.id)}>
        {t("連絡済み")}</button>
      <button className={BTN2} onClick={() => startEdit(c)}>
        {t("編集")}</button>
      <button className={BTN2} onClick={() => duplicateContact(c)}>
        {t("複製")}</button>
      <button className={BTN2} onClick={() => void copyContact(c)}>
        {t("コピー")}</button>
      {confirmDeleteId === c.id ? (
        <>
          <button className="rounded bg-red-600 px-2 py-1 text-xs text-white" onClick={() => remove(c.id)}>
            {t("本当に削除")}</button>
          <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>
            {t("やめる")}</button>
        </>
      ) : (
        <button
          className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
          onClick={() => setConfirmDeleteId(c.id)}
        >
          {t("削除")}</button>
      )}
    </div>
  );

  return (
    <div className={ROOT}>
      <AppHeader title={t("連絡先")} />
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={CARD}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("全連絡先")}</div>
          <div className="text-2xl font-bold">{contacts.length}</div>
        </div>
        <div className={CARD}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("お気に入り")}</div>
          <div className="text-2xl font-bold">{favCount}</div>
        </div>
        <div className={CARD}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("今月の誕生日")}</div>
          <div className="text-2xl font-bold">{monthBirthdays.length}</div>
        </div>
        <div className={CARD}>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t("グループ数")}</div>
          <div className="text-2xl font-bold">{groupNames.length}</div>
        </div>
      </div>

      {monthBirthdays.length > 0 && (
        <div className={CARD}>
          <div className="mb-1 text-sm font-semibold"><LucideGlyph name="cake" size={14} /> {t("今月の誕生日")}</div>
          <div className="flex flex-wrap gap-2 text-sm">
            {monthBirthdays.map((c) => (
              <span key={c.id} className="rounded bg-slate-100 dark:bg-slate-900/60 px-2 py-1">
                {c.name}（{birthdayMonth(c.birthday)}/{birthdayDay(c.birthday)}）
              </span>
            ))}
          </div>
        </div>
      )}

      {dupIds.size > 0 && (
        <div className="rounded-xl bg-red-900/40 p-3 text-sm text-red-100">
          <LucideGlyph name="triangle-alert" size={14} /> {t("電話番号またはメールが重複している連絡先が {count} 件あります", { count: dupIds.size })}
        </div>
      )}

      <div className={`${CARD} flex flex-col gap-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${IN} min-w-32 flex-1`}
            placeholder={t("名前・かな・電話・メールで検索")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className={BTN} onClick={() => startEdit(null)}>
            {t("＋ 追加")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={favOnly ? BTN : BTN2} onClick={() => setFavOnly((v) => !v)}>
            <LucideGlyph name="star" size={13} color="#f59e0b" /> {t("お気に入りのみ")}</button>
          <button className={dupOnly ? BTN : BTN2} onClick={() => setDupOnly((v) => !v)} disabled={dupIds.size === 0}>
            <LucideGlyph name="triangle-alert" size={13} /> {t("重複かも")}（{dupIds.size}）</button>
          <select className={SEL} value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} aria-label={t("グループ")}>
            <option value="all">{t("すべてのグループ")}</option>
            {groupNames.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select className={SEL} value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} aria-label={t("並び替え")}>
            <option value="kana">{t("名前順")}</option>
            <option value="recent">{t("最近連絡した順")}</option>
            <option value="created">{t("登録が新しい順")}</option>
            <option value="birthday">{t("誕生日が近い順")}</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className={BTN2} onClick={exportVcf} disabled={contacts.length === 0}>
            {t("vCard エクスポート")}</button>
          <button className={BTN2} onClick={() => importRef.current?.click()}>
            {t("vCard インポート")}</button>
          <button className={BTN2} onClick={exportCsv} disabled={contacts.length === 0}>
            {t("CSV エクスポート")}</button>
          <button className={BTN2} onClick={() => csvRef.current?.click()}>
            {t("CSV インポート")}</button>
          <input ref={importRef} type="file" accept=".vcf,text/vcard,text/x-vcard" className="hidden" onChange={(e) => void importVcf(e)} />
          <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void importCsv(e)} />
        </div>
      </div>

      {editId !== null && (
        <div className={`${CARD} flex max-w-md flex-col gap-2`}>
          <div className="text-sm font-semibold">{editId === "new" ? t("連絡先を追加") : t("連絡先を編集")}</div>
          <label className={LBL}>
            {t("名前")}<input className={IN} value={fName} onChange={(e) => setFName(e.target.value)} />
          </label>
          <label className={LBL}>
            {t("かな")}<input className={IN} value={fKana} onChange={(e) => setFKana(e.target.value)} />
          </label>
          <label className={LBL}>
            {t("電話番号")}<input className={IN} value={fPhone} onChange={(e) => setFPhone(e.target.value)} />
          </label>
          <label className={LBL}>
            {t("メール")}<input className={IN} value={fEmail} onChange={(e) => setFEmail(e.target.value)} />
          </label>
          <label className={LBL}>
            {t("グループ")}<input className={IN} value={fGroup} onChange={(e) => setFGroup(e.target.value)} list="contact-groups" placeholder={t("例：家族、仕事")} />
            <datalist id="contact-groups">
              {groupNames.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </label>
          <label className={LBL}>
            {t("誕生日")}<input className={IN} type="date" value={fBirthday} onChange={(e) => setFBirthday(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={fFavorite} onChange={(v) => setFFavorite(v)} />
            {t("お気に入りに登録")}
          </label>
          <label className={LBL}>
            {t("メモ")}<input className={IN} value={fMemo} onChange={(e) => setFMemo(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className={BTN} onClick={save}>
              {t("保存")}</button>
            <button className={BTN2} onClick={() => setEditId(null)}>
              {t("キャンセル")}</button>
          </div>
        </div>
      )}

      {contacts.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("連絡先がまだありません。「＋ 追加」から登録できます。")}</p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("検索に一致する連絡先がありません。")}</p>
      ) : sortMode === "kana" ? (
        <div className="flex flex-col gap-3">
          {rowOrder.map((row) => {
            const inRow = sorted.filter((c) => rowOf(c) === row);
            if (inRow.length === 0) return null;
            return (
              <div key={row} className={`${CARD} flex flex-col gap-1`}>
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{row}</div>
                {inRow.map(renderRow)}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={`${CARD} flex flex-col gap-1`}>{sorted.map(renderRow)}</div>
      )}
      <p className="text-xs text-slate-500">{t("全")}{contacts.length} {t("件")}</p>
    </div>
  );
}

/* ================= 表計算ミニ ================= */

const COLS = 12; // A-L
const ROWS = 20;

function colName(i: number): string {
  return String.fromCharCode(65 + i);
}
function cellKey(col: number, row: number): string {
  return `${colName(col)}${row + 1}`;
}

/** Evaluate a cell: returns display string. `visiting` guards cycles. */
function evalCell(
  key: string,
  cells: Record<string, string>,
  visiting: Set<string>,
  depth: number,
): string {
  const raw = cells[key];
  if (raw === undefined || raw === "") return "";
  if (!raw.startsWith("=")) return raw;
  if (depth > 50) return "#CYCLE!";
  if (visiting.has(key)) return "#CYCLE!";
  visiting.add(key);
  try {
    const v = evalFormula(raw.slice(1), cells, visiting, depth + 1);
    return formatNum(v);
  } catch (e) {
    return e instanceof Error && e.message === "#CYCLE!" ? "#CYCLE!" : "#ERR!";
  } finally {
    visiting.delete(key);
  }
}

function cellNumber(
  key: string,
  cells: Record<string, string>,
  visiting: Set<string>,
  depth: number,
): number {
  const raw = cells[key];
  if (raw === undefined || raw === "") return 0;
  if (!raw.startsWith("=")) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  if (depth > 50 || visiting.has(key)) throw new Error("#CYCLE!");
  visiting.add(key);
  try {
    return evalFormula(raw.slice(1), cells, visiting, depth + 1);
  } finally {
    visiting.delete(key);
  }
}

function formatNum(v: number): string {
  if (!Number.isFinite(v)) return "#ERR!";
  const r = Math.round(v * 1e10) / 1e10;
  return String(r);
}

interface Token {
  t: "num" | "cell" | "op" | "func" | "colon";
  v: string;
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = src.toUpperCase();
  while (i < s.length) {
    const ch = s[i];
    if (ch === " " || ch === "\t") {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      tokens.push({ t: "num", v: s.slice(i, j) });
      i = j;
      continue;
    }
    if (/[A-Z]/.test(ch)) {
      let j = i;
      while (j < s.length && /[A-Z]/.test(s[j])) j++;
      const letters = s.slice(i, j);
      let k = j;
      while (k < s.length && /[0-9]/.test(s[k])) k++;
      if (k > j && (letters === "SUM" || letters === "AVG" || letters === "MIN" || letters === "MAX") === false) {
        tokens.push({ t: "cell", v: letters + s.slice(j, k) });
        i = k;
        continue;
      }
      tokens.push({ t: "func", v: letters });
      i = j;
      continue;
    }
    if ("+-*/(),".includes(ch)) {
      tokens.push({ t: "op", v: ch });
      i++;
      continue;
    }
    if (ch === ":") {
      tokens.push({ t: "colon", v: ch });
      i++;
      continue;
    }
    throw new Error("#ERR!");
  }
  return tokens;
}

function parseRef(ref: string): { col: number; row: number } {
  const m = /^([A-Z]+)([0-9]+)$/.exec(ref);
  if (!m) throw new Error("#ERR!");
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col: col - 1, row: Number(m[2]) - 1 };
}

function evalFormula(
  src: string,
  cells: Record<string, string>,
  visiting: Set<string>,
  depth: number,
): number {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr(): number {
    let v = parseTerm();
    while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
      const op = next().v;
      const rhs = parseTerm();
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }
  function parseTerm(): number {
    let v = parseFactor();
    while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/")) {
      const op = next().v;
      const rhs = parseFactor();
      v = op === "*" ? v * rhs : v / rhs;
    }
    return v;
  }
  function parseFactor(): number {
    const tk = peek();
    if (!tk) throw new Error("#ERR!");
    if (tk.t === "op" && tk.v === "-") {
      next();
      return -parseFactor();
    }
    if (tk.t === "op" && tk.v === "+") {
      next();
      return parseFactor();
    }
    if (tk.t === "op" && tk.v === "(") {
      next();
      const v = parseExpr();
      const close = next();
      if (!close || close.t !== "op" || close.v !== ")") throw new Error("#ERR!");
      return v;
    }
    if (tk.t === "num") {
      next();
      const n = Number(tk.v);
      if (!Number.isFinite(n)) throw new Error("#ERR!");
      return n;
    }
    if (tk.t === "cell") {
      next();
      return cellNumber(tk.v, cells, visiting, depth);
    }
    if (tk.t === "func") {
      next();
      const fname = tk.v;
      if (!["SUM", "AVG", "MIN", "MAX", "COUNT", "PRODUCT", "ABS", "ROUND", "MEDIAN"].includes(fname)) throw new Error("#ERR!");
      const open = next();
      if (!open || open.t !== "op" || open.v !== "(") throw new Error("#ERR!");
      const args: number[] = [];
      const prodArgs: number[] = [];
      let countNonEmpty = 0;
      let rangeForm = false;
      // range form A1:B5
      if (peek()?.t === "cell" && tokens[pos + 1]?.t === "colon") {
        rangeForm = true;
        const from = next().v;
        next(); // colon
        const toTk = next();
        if (!toTk || toTk.t !== "cell") throw new Error("#ERR!");
        const a = parseRef(from);
        const b = parseRef(toTk.v);
        for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
          for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
            if (c < 0 || c >= 26 || r < 0 || r >= 1000) continue;
            const key = cellKey(c, r);
            const raw = cells[key];
            const v = cellNumber(key, cells, visiting, depth);
            args.push(v);
            if (raw !== undefined && raw !== "") { countNonEmpty++; prodArgs.push(v); }
          }
        }
      } else {
        args.push(parseExpr());
        while (peek()?.t === "op" && peek().v === ",") {
          next();
          args.push(parseExpr());
        }
      }
      const close = next();
      if (!close || close.t !== "op" || close.v !== ")") throw new Error("#ERR!");
      if (fname === "SUM") return args.reduce((x, y) => x + y, 0);
      if (fname === "AVG") return args.length ? args.reduce((x, y) => x + y, 0) / args.length : 0;
      if (fname === "MIN") return args.length ? Math.min(...args) : 0;
      if (fname === "MAX") return args.length ? Math.max(...args) : 0;
      if (fname === "COUNT") return rangeForm ? countNonEmpty : args.length;
      if (fname === "PRODUCT") return (rangeForm ? prodArgs : args).reduce((x, y) => x * y, 1);
      if (fname === "ABS") return Math.abs(args[0] ?? 0);
      if (fname === "MEDIAN") {
        const src = rangeForm ? prodArgs : args;
        if (src.length === 0) return 0;
        const srt = [...src].sort((x, y) => x - y);
        const mid = Math.floor(srt.length / 2);
        return srt.length % 2 === 1 ? srt[mid] : (srt[mid - 1] + srt[mid]) / 2;
      }
      // ROUND(x) / ROUND(x, digits)
      return args.length > 1 ? Math.round((args[0] ?? 0) * 10 ** args[1]) / 10 ** args[1] : Math.round(args[0] ?? 0);
    }
    throw new Error("#ERR!");
  }

  const v = parseExpr();
  if (pos !== tokens.length) throw new Error("#ERR!");
  return v;
}

/* RFC4180 風 CSV パーサ（引用符・セル内カンマ/改行/"" エスケープ対応） */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      rows.push(row); row = [];
    } else cur += ch;
  }
  if (cur !== "" || row.length > 0) { row.push(cur); rows.push(row); }
  return rows;
}

export function SpreadsheetApp() {
  const phone = usePhoneLayout();
  const [cells, setCells] = useLocal<Record<string, string>>("webos.sheet", {});
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [comma, setComma] = useLocal("webos.sheet.comma.v1", false);
  const [wide, setWide] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const [snapshots, setSnapshots] = useLocal<{ name: string; cells: Record<string, string> }[]>("webos.sheet.snapshots.v1", []);
  const [snapName, setSnapName] = useState("");
  const [undoStack, setUndoStack] = useState<Record<string, string>[]>([]);
  const [redoStack, setRedoStack] = useState<Record<string, string>[]>([]);
  const [copied, setCopied] = useState("");
  const csvRef = useRef<HTMLInputElement>(null);
  const focusSnapshot = useRef<Record<string, string> | null>(null);

  const display = (key: string): string => {
    if (focusKey === key) return cells[key] ?? "";
    const v = evalCell(key, cells, new Set(), 0);
    if (comma && v !== "" && !v.startsWith("#")) {
      const n = Number(v);
      if (Number.isFinite(n)) return n.toLocaleString("ja-JP", { maximumFractionDigits: 10 });
    }
    return v;
  };

  const setCell = (key: string, value: string) => {
    setCells((prev) => {
      const nextMap = { ...prev };
      if (value === "") delete nextMap[key];
      else nextMap[key] = value;
      return nextMap;
    });
  };
  const onCellFocus = (key: string) => {
    setFocusKey(key);
    focusSnapshot.current = cells;
  };
  const onCellBlur = (key: string) => {
    setFocusKey((k) => (k === key ? null : k));
    if (focusSnapshot.current && focusSnapshot.current !== cells) {
      const snap = focusSnapshot.current;
      setUndoStack((s) => [...s.slice(-19), snap]);
      setRedoStack([]);
    }
    focusSnapshot.current = null;
  };
  const undo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((s) => [...s.slice(-19), cells]);
    setCells(prev);
    setUndoStack((s) => s.slice(0, -1));
  };
  const redo = () => {
    if (redoStack.length === 0) return;
    const nextMap = redoStack[redoStack.length - 1];
    setUndoStack((s) => [...s.slice(-19), cells]);
    setCells(nextMap);
    setRedoStack((s) => s.slice(0, -1));
  };

  const stats = (() => {
    let count = 0, sum = 0, nums = 0;
    let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
    for (const key of Object.keys(cells)) {
      count++;
      const v = evalCell(key, cells, new Set(), 0);
      const n = Number(v);
      if (v !== "" && !v.startsWith("#") && Number.isFinite(n)) {
        sum += n; nums++;
        if (n < min) min = n;
        if (n > max) max = n;
      }
    }
    return { count, sum, avg: nums ? sum / nums : 0, nums, min: nums ? min : 0, max: nums ? max : 0 };
  })();

  const runSearch = () => {
    const q = query.trim();
    if (!q) { setFound([]); return; }
    const hits = Object.keys(cells).filter((key) =>
      (cells[key] ?? "").includes(q) || evalCell(key, cells, new Set(), 0).includes(q));
    setFound(hits);
    if (hits.length > 0) {
      setFocusKey(hits[0]);
      document.getElementById(`sheet-cell-${hits[0]}`)?.scrollIntoView({ block: "center" });
    }
  };

  const gridText = (sep: string): string => {
    const lines: string[] = [];
    for (let r = 0; r < ROWS; r++) {
      const row: string[] = [];
      for (let c = 0; c < COLS; c++) row.push(evalCell(cellKey(c, r), cells, new Set(), 0));
      lines.push(row.join(sep));
    }
    return lines.join("\n");
  };
  const copyGrid = async (kind: "tsv" | "html") => {
    const text = kind === "tsv"
      ? gridText("\t")
      : `<table>${Array.from({ length: ROWS }, (_, r) => `<tr>${Array.from({ length: COLS }, (_, c) => `<td>${evalCell(cellKey(c, r), cells, new Set(), 0)}</td>`).join("")}</tr>`).join("")}</table>`;
    try { await navigator.clipboard.writeText(text); setCopied(t("コピーしました")); }
    catch { setCopied(t("コピーに失敗しました")); }
  };

  const exportCsv = () => {
    const lines: string[] = [];
    for (let r = 0; r < ROWS; r++) {
      const row: string[] = [];
      for (let c = 0; c < COLS; c++) {
        const v = evalCell(cellKey(c, r), cells, new Set(), 0);
        row.push(v.includes(",") || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v);
      }
      lines.push(row.join(","));
    }
    saveBlob(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), "sheet.csv");
    setNotice(t("計算結果を sheet.csv にエクスポートしました"));
  };

  const importCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const text = await f.text();
      const nextMap: Record<string, string> = {};
      parseCsv(text).slice(0, ROWS).forEach((parts, r) => {
        parts.slice(0, COLS).forEach((p, c) => {
          const v = p.trim();
          if (v) nextMap[cellKey(c, r)] = v;
        });
      });
      setUndoStack((s) => [...s.slice(-19), cells]);
      setRedoStack([]);
      setCells(nextMap);
      setNotice(t("CSV をインポートしました"));
    } catch (err) {
      setNotice(t("インポートに失敗しました: {msg}", { "msg": errMsg(err) }));
    }
  };

  const focusRaw = focusKey ? cells[focusKey] ?? "" : "";
  const focusVal = focusKey ? evalCell(focusKey, cells, new Set(), 0) : "";

  return (
    <div className={ROOT}>
      <AppHeader title={t("表計算ミニ")} />
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {t("セルに数値・文字・式（=A1+B2、=SUM(A1:B5) など）を入力できます。式は四則演算・括弧・セル参照・SUM/AVG/MIN/MAX/COUNT/PRODUCT/ABS/ROUND に対応。編集中は式、確定すると計算結果が表示されます。")}</p>
      {notice && <div className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3"><div className="text-[11px] text-slate-500 dark:text-slate-400">{t("使用セル")}</div><div className="mt-0.5 text-lg font-bold leading-tight">{stats.count} / {COLS * ROWS}</div></div>
        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3"><div className="text-[11px] text-slate-500 dark:text-slate-400">{t("数値の合計")}</div><div className="mt-0.5 text-lg font-bold leading-tight">{Math.round(stats.sum * 100) / 100}</div></div>
        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3"><div className="text-[11px] text-slate-500 dark:text-slate-400">{t("数値の平均")}</div><div className="mt-0.5 text-lg font-bold leading-tight">{stats.nums ? Math.round(stats.avg * 100) / 100 : "—"}</div></div>
        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3"><div className="text-[11px] text-slate-500 dark:text-slate-400">{t("数値の最大・最小")}</div><div className="mt-0.5 text-lg font-bold leading-tight">{stats.nums ? `${Math.round(stats.max * 100) / 100} 〜 ${Math.round(stats.min * 100) / 100}` : "—"}</div></div>
      </div>
      {focusKey && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-2 text-sm">
          <span className="font-mono font-bold">{focusKey}</span>
          <input className={`${IN} min-w-40 flex-1 font-mono`} value={focusRaw} onChange={(e) => setCell(focusKey, e.target.value)} placeholder={t("数式バー：選択中のセルの内容")} />
          <span className="text-slate-500 dark:text-slate-400">＝ {focusVal}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN2} onClick={exportCsv}>{t("CSV エクスポート")}</button>
        <button className={BTN2} onClick={() => csvRef.current?.click()}>{t("CSV インポート")}</button>
        <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void importCsv(e)} />
        <button className={BTN2} disabled={undoStack.length === 0} onClick={undo}>{<I18nText jp={"元に戻す"} />}</button>
        <button className={BTN2} disabled={redoStack.length === 0} onClick={redo}>{<I18nText jp={"やり直す"} />}</button>
        <button className={BTN2} onClick={() => void copyGrid("tsv")}>{t("表をコピー（TSV）")}</button>
        <button className={BTN2} onClick={() => void copyGrid("html")}>{t("表をコピー（HTML）")}</button>
        {copied && <span className="text-sm text-emerald-300">{copied}</span>}
        <label className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300"><Switch checked={comma} onChange={(v) => setComma(v)} label={t("3桁区切り")} />{t("3桁区切り")}</label>
        <label className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300"><Switch checked={wide} onChange={(v) => setWide(v)} label={t("列を広く")} />{t("列を広く")}</label>
        {confirmClear ? (
          <>
            <span className="text-sm text-amber-300">{t("全セルを消しますか？")}</span>
            <button
              className="rounded bg-red-600 px-3 py-1.5 text-sm text-white"
              onClick={() => {
                setUndoStack((s) => [...s.slice(-19), cells]);
                setRedoStack([]);
                setCells({});
                setConfirmClear(false);
                setNotice(t("全てクリアしました"));
              }}
            >
              {t("クリアする")}</button>
            <button className={BTN2} onClick={() => setConfirmClear(false)}>{t("キャンセル")}</button>
          </>
        ) : (
          <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => setConfirmClear(true)}>
            {t("全クリア")}</button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={IN} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("セルを検索（値・式）")} onKeyDown={(e) => e.key === "Enter" && runSearch()} />
        <button className={BTN2} onClick={runSearch}>{t("検索")}</button>
        {found.length > 0 && (
          <span className="flex flex-wrap items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
            {found.length}{t("件")}:
            {found.slice(0, 8).map((k) => (
              <button key={k} className="rounded bg-slate-700 px-1.5 py-0.5 font-mono text-xs" onClick={() => { setFocusKey(k); document.getElementById(`sheet-cell-${k}`)?.scrollIntoView({ block: "center" }); }}>{k}</button>
            ))}
          </span>
        )}
        <span className="mx-2 text-slate-600">|</span>
        <input className={IN} value={snapName} onChange={(e) => setSnapName(e.target.value)} placeholder={t("スナップショット名")} />
        <button className={BTN2} onClick={() => {
          if (!snapName.trim()) return;
          setSnapshots((s) => [...s.filter((x) => x.name !== snapName.trim()), { name: snapName.trim(), cells }]);
          setSnapName("");
          setNotice(t("スナップショットを保存しました"));
        }}>{t("今の状態を保存")}</button>
        {snapshots.map((s) => (
          <span key={s.name} className="flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-sm">
            <button onClick={() => { setUndoStack((u) => [...u.slice(-19), cells]); setRedoStack([]); setCells(s.cells); }}>{s.name}</button>
            <button className="text-rose-400" onClick={() => setSnapshots((x) => x.filter((y) => y.name !== s.name))}><LucideGlyph name="x" size={13} /></button>
          </span>
        ))}
      </div>
      <div className="overflow-auto rounded bg-slate-100 dark:bg-slate-900/60 p-1">
        <table className="border-collapse">
          <thead>
            <tr>
              <th className={`w-8 border border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 dark:text-slate-400 ${phone ? "sticky left-0 top-0 z-20" : ""}`}></th>
              {Array.from({ length: COLS }, (_, c) => (
                <th key={c} className={`${wide ? "w-32" : "w-20"} border border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 ${phone ? "sticky top-0 z-10" : ""}`}>
                  {colName(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ROWS }, (_, r) => (
              <tr key={r}>
                <th className={`border border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs text-slate-500 dark:text-slate-400 ${phone ? "sticky left-0 z-10" : ""}`}>{r + 1}</th>
                {Array.from({ length: COLS }, (_, c) => {
                  const key = cellKey(c, r);
                  const val = display(key);
                  const isErr = val.startsWith("#");
                  const isFound = found.includes(key);
                  return (
                    <td key={key} className="border border-slate-700 p-0">
                      <input
                        id={`sheet-cell-${key}`}
                        className={`${wide ? "w-32" : "w-20"} bg-transparent px-1 py-1 text-right text-xs outline-none focus:bg-slate-100 dark:bg-slate-800 focus:ring-1 focus:ring-sky-500 ${
                          isErr ? "text-red-300" : "text-slate-100"
                        } ${isFound ? "bg-amber-500/20" : ""}`}
                        value={val}
                        onFocus={() => onCellFocus(key)}
                        onBlur={() => onCellBlur(key)}
                        onChange={(e) => setCell(key, e.target.value)}
                        onKeyDown={(e) => {
                          const focusCell = (cc: number, rr: number) => {
                            e.preventDefault();
                            document.getElementById(`sheet-cell-${cellKey(Math.max(0, Math.min(COLS - 1, cc)), Math.max(0, Math.min(ROWS - 1, rr)))}`)?.focus();
                          };
                          if (e.key === "Enter") focusCell(c, r + 1);
                          else if (e.key === "ArrowDown") focusCell(c, r + 1);
                          else if (e.key === "ArrowUp") focusCell(c, r - 1);
                          else if (e.key === "ArrowLeft" && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) focusCell(c - 1, r);
                          else if (e.key === "ArrowRight" && e.currentTarget.selectionStart === e.currentTarget.value.length && e.currentTarget.selectionEnd === e.currentTarget.value.length) focusCell(c + 1, r);
                        }}
                        aria-label={key}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
