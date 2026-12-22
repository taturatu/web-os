import { useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { saveBlob } from "../../lib/download";
import { usePhoneLayout } from "../../lib/phoneLayout";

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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const filtered = contacts.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.kana.toLowerCase().includes(q);
  });

  const startEdit = (c: Contact | null) => {
    setEditId(c ? c.id : "new");
    setFName(c?.name ?? "");
    setFKana(c?.kana ?? "");
    setFPhone(c?.phone ?? "");
    setFEmail(c?.email ?? "");
    setFMemo(c?.memo ?? "");
    setError(null);
  };

  const save = () => {
    if (!fName.trim()) {
      setError("名前を入力してください");
      return;
    }
    const entry: Contact = {
      id: editId && editId !== "new" ? editId : newId("c"),
      name: fName.trim(),
      kana: fKana.trim(),
      phone: fPhone.trim(),
      email: fEmail.trim(),
      memo: fMemo.trim(),
    };
    setContacts((prev) =>
      editId && editId !== "new" ? prev.map((c) => (c.id === entry.id ? entry : c)) : [...prev, entry],
    );
    setEditId(null);
    setError(null);
    setNotice("保存しました");
  };

  const remove = (id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
    setConfirmDeleteId(null);
    setNotice("削除しました");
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
          c.memo ? `NOTE:${c.memo}` : "",
          "END:VCARD",
        ]
          .filter(Boolean)
          .join("\r\n"),
      )
      .join("\r\n");
    saveBlob(new Blob([text], { type: "text/vcard;charset=utf-8" }), "contacts.vcf");
    setNotice(`${contacts.length} 件を contacts.vcf にエクスポートしました`);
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
        added.push({
          id: newId("c"),
          name,
          kana: "",
          phone: get("TEL"),
          email: get("EMAIL"),
          memo: get("NOTE"),
        });
      }
      if (added.length === 0) {
        setError("インポートできる連絡先が見つかりませんでした（FN のあるカードが必要です）");
        return;
      }
      setContacts((prev) => [...prev, ...added]);
      setError(null);
      setNotice(`${added.length} 件をインポートしました`);
    } catch (err) {
      setError(`インポートに失敗しました: ${errMsg(err)}`);
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>📇 連絡先</div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={IN}
          placeholder="名前・かなで検索"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className={BTN} onClick={() => startEdit(null)}>
          ＋ 追加
        </button>
        <button className={BTN2} onClick={exportVcf} disabled={contacts.length === 0}>
          vCard エクスポート
        </button>
        <button className={BTN2} onClick={() => importRef.current?.click()}>
          vCard インポート
        </button>
        <input ref={importRef} type="file" accept=".vcf,text/vcard,text/x-vcard" className="hidden" onChange={(e) => void importVcf(e)} />
      </div>

      {editId !== null && (
        <div className="flex max-w-md flex-col gap-2 rounded bg-slate-800/60 p-3">
          <div className="text-sm font-semibold">{editId === "new" ? "連絡先を追加" : "連絡先を編集"}</div>
          <label className={LBL}>
            名前
            <input className={IN} value={fName} onChange={(e) => setFName(e.target.value)} />
          </label>
          <label className={LBL}>
            かな
            <input className={IN} value={fKana} onChange={(e) => setFKana(e.target.value)} />
          </label>
          <label className={LBL}>
            電話番号
            <input className={IN} value={fPhone} onChange={(e) => setFPhone(e.target.value)} />
          </label>
          <label className={LBL}>
            メール
            <input className={IN} value={fEmail} onChange={(e) => setFEmail(e.target.value)} />
          </label>
          <label className={LBL}>
            メモ
            <input className={IN} value={fMemo} onChange={(e) => setFMemo(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className={BTN} onClick={save}>
              保存
            </button>
            <button className={BTN2} onClick={() => setEditId(null)}>
              キャンセル
            </button>
          </div>
        </div>
      )}

      {contacts.length === 0 ? (
        <p className="text-sm text-slate-400">連絡先がまだありません。「＋ 追加」から登録できます。</p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-slate-400">検索に一致する連絡先がありません。</p>
      ) : (
        <div className="flex flex-col gap-1">
          {filtered.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2 rounded bg-slate-800/60 px-2 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{c.name}</span>
                {c.kana && <span className="ml-2 text-xs text-slate-400">（{c.kana}）</span>}
                <div className="text-xs text-slate-400">
                  {c.phone && <span>📞 {c.phone} </span>}
                  {c.email && <span>✉️ {c.email} </span>}
                  {c.memo && <span>📝 {c.memo}</span>}
                </div>
              </div>
              <button className={BTN2} onClick={() => startEdit(c)}>
                編集
              </button>
              {confirmDeleteId === c.id ? (
                <>
                  <button className="rounded bg-red-600 px-2 py-1 text-xs text-white" onClick={() => remove(c.id)}>
                    本当に削除
                  </button>
                  <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>
                    やめる
                  </button>
                </>
              ) : (
                <button
                  className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                  onClick={() => setConfirmDeleteId(c.id)}
                >
                  削除
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">全 {contacts.length} 件</p>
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
      if (!["SUM", "AVG", "MIN", "MAX"].includes(fname)) throw new Error("#ERR!");
      const open = next();
      if (!open || open.t !== "op" || open.v !== "(") throw new Error("#ERR!");
      const args: number[] = [];
      // range form A1:B5
      if (peek()?.t === "cell" && tokens[pos + 1]?.t === "colon") {
        const from = next().v;
        next(); // colon
        const toTk = next();
        if (!toTk || toTk.t !== "cell") throw new Error("#ERR!");
        const a = parseRef(from);
        const b = parseRef(toTk.v);
        for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
          for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) {
            if (c < 0 || c >= 26 || r < 0 || r >= 1000) continue;
            args.push(cellNumber(cellKey(c, r), cells, visiting, depth));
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
      return args.length ? Math.max(...args) : 0;
    }
    throw new Error("#ERR!");
  }

  const v = parseExpr();
  if (pos !== tokens.length) throw new Error("#ERR!");
  return v;
}

export function SpreadsheetApp() {
  const phone = usePhoneLayout();
  const [cells, setCells] = useLocal<Record<string, string>>("webos.sheet", {});
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const csvRef = useRef<HTMLInputElement>(null);

  const display = (key: string): string => {
    if (focusKey === key) return cells[key] ?? "";
    return evalCell(key, cells, new Set(), 0);
  };

  const setCell = (key: string, value: string) => {
    setCells((prev) => {
      const nextMap = { ...prev };
      if (value === "") delete nextMap[key];
      else nextMap[key] = value;
      return nextMap;
    });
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
    setNotice("計算結果を sheet.csv にエクスポートしました");
  };

  const importCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const text = await f.text();
      const nextMap: Record<string, string> = {};
      const lines = text.split(/\r?\n/).slice(0, ROWS);
      lines.forEach((line, r) => {
        const parts = line.split(",").slice(0, COLS);
        parts.forEach((p, c) => {
          const v = p.trim();
          if (v) nextMap[cellKey(c, r)] = v;
        });
      });
      setCells(nextMap);
      setNotice("CSV をインポートしました（単純なカンマ分割のため、引用符内のカンマは扱えません）");
    } catch (err) {
      setNotice(`インポートに失敗しました: ${errMsg(err)}`);
    }
  };

  return (
    <div className={ROOT}>
      <div className={H}>📊 表計算ミニ</div>
      <p className="text-xs text-slate-400">
        セルに数値・文字・式（=A1+B2、=SUM(A1:B5) など）を入力できます。式は四則演算・括弧・セル参照・SUM/AVG/MIN/MAX に対応。編集中は式、確定すると計算結果が表示されます。
      </p>
      {notice && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}
      <div className="flex flex-wrap gap-2">
        <button className={BTN2} onClick={exportCsv}>
          CSV エクスポート
        </button>
        <button className={BTN2} onClick={() => csvRef.current?.click()}>
          CSV インポート
        </button>
        <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void importCsv(e)} />
        {confirmClear ? (
          <>
            <span className="text-sm text-amber-300">全セルを消しますか？</span>
            <button
              className="rounded bg-red-600 px-3 py-1.5 text-sm text-white"
              onClick={() => {
                setCells({});
                setConfirmClear(false);
                setNotice("全てクリアしました");
              }}
            >
              クリアする
            </button>
            <button className={BTN2} onClick={() => setConfirmClear(false)}>
              キャンセル
            </button>
          </>
        ) : (
          <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => setConfirmClear(true)}>
            全クリア
          </button>
        )}
      </div>
      <div className="overflow-auto rounded bg-slate-900/60 p-1">
        <table className="border-collapse">
          <thead>
            <tr>
              <th className={`w-8 border border-slate-700 bg-slate-800 text-xs text-slate-400 ${phone ? "sticky left-0 top-0 z-20" : ""}`}></th>
              {Array.from({ length: COLS }, (_, c) => (
                <th key={c} className={`w-20 border border-slate-700 bg-slate-800 text-xs text-slate-300 ${phone ? "sticky top-0 z-10" : ""}`}>
                  {colName(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ROWS }, (_, r) => (
              <tr key={r}>
                <th className={`border border-slate-700 bg-slate-800 text-xs text-slate-400 ${phone ? "sticky left-0 z-10" : ""}`}>{r + 1}</th>
                {Array.from({ length: COLS }, (_, c) => {
                  const key = cellKey(c, r);
                  const val = display(key);
                  const isErr = val.startsWith("#");
                  return (
                    <td key={key} className="border border-slate-700 p-0">
                      <input
                        className={`w-20 bg-transparent px-1 py-1 text-right text-xs outline-none focus:bg-slate-800 focus:ring-1 focus:ring-sky-500 ${
                          isErr ? "text-red-300" : "text-slate-100"
                        }`}
                        value={val}
                        onFocus={() => setFocusKey(key)}
                        onBlur={() => setFocusKey((k) => (k === key ? null : k))}
                        onChange={(e) => setCell(key, e.target.value)}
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
