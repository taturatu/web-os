import { useEffect, useRef, useState } from "react";
import { BTN, BTN2, H, IN, LBL, ROOT } from "./shared";
import {
  createUser,
  deleteUser,
  lockNow,
  removeUserPassword,
  renameUser,
  setUserPassword,
  useUsers,
  userHasPassword,
  verifyUserPassword,
  switchUser,
} from "../../lib/users";
import { updateSettings, useOsSettings } from "../../lib/settings";

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const ICON_PRESETS = ["😀", "🦊", "🐱", "🐶", "🦁", "🐼", "🚀", "🌸", "⚽", "🎮"];

/* ================= ユーザー ================= */

export function UsersApp() {
  const { users, active } = useUsers();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 新規作成
  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState(ICON_PRESETS[0]);
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");

  // 現在ユーザーの編集
  const [editName, setEditName] = useState(active.name);
  const [editIcon, setEditIcon] = useState(active.icon);
  useEffect(() => {
    setEditName(active.name);
    setEditIcon(active.icon);
  }, [active.id, active.name, active.icon]);

  // パスワード管理（現在ユーザー）
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNext, setPwNext] = useState("");
  const [pwNext2, setPwNext2] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const hasPw = userHasPassword(active.id);

  const create = async () => {
    setError(null);
    setNotice(null);
    if (!newName.trim()) {
      setError("名前を入力してください");
      return;
    }
    if (newPw && newPw !== newPw2) {
      setError("パスワードが確認用と一致しません");
      return;
    }
    try {
      const u = createUser(newName, newIcon || "😀");
      if (newPw) await setUserPassword(u.id, newPw);
      setNewName("");
      setNewPw("");
      setNewPw2("");
      setNotice(`ユーザー「${u.name}」を作成しました`);
    } catch (e) {
      setError(`作成に失敗しました: ${errMsg(e)}`);
    }
  };

  const saveProfile = () => {
    renameUser(active.id, editName, editIcon);
    setNotice("名前とアイコンを更新しました");
  };

  const savePassword = async () => {
    setError(null);
    setNotice(null);
    if (hasPw) {
      const ok = await verifyUserPassword(active.id, pwCurrent);
      if (!ok) {
        setError("現在のパスワードが違います");
        return;
      }
    }
    if (!pwNext) {
      setError("新しいパスワードを入力してください");
      return;
    }
    if (pwNext !== pwNext2) {
      setError("新しいパスワードが確認用と一致しません");
      return;
    }
    try {
      await setUserPassword(active.id, pwNext);
      setPwCurrent("");
      setPwNext("");
      setPwNext2("");
      setNotice("パスワードを設定しました");
    } catch (e) {
      setError(`パスワードの設定に失敗しました: ${errMsg(e)}`);
    }
  };

  const removePw = async () => {
    setError(null);
    const ok = await verifyUserPassword(active.id, pwCurrent);
    if (!ok) {
      setError("現在のパスワードが違います");
      return;
    }
    removeUserPassword(active.id);
    setPwCurrent("");
    setNotice("パスワードを解除しました");
  };

  const iconPicker = (value: string, set: (v: string) => void) => (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1">
        {ICON_PRESETS.map((ic) => (
          <button
            key={ic}
            className={`rounded px-2 py-1 text-lg ${value === ic ? "bg-sky-700" : "bg-slate-800"}`}
            onClick={() => set(ic)}
            type="button"
          >
            {ic}
          </button>
        ))}
      </div>
      <input
        className={`${IN} max-w-32`}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder="自由入力"
        maxLength={4}
      />
    </div>
  );

  return (
    <div className={ROOT}>
      <div className={H}>👥 ユーザー</div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="flex flex-col gap-1">
        {users.map((u) => (
          <div
            key={u.id}
            className={`flex flex-wrap items-center gap-2 rounded px-2 py-2 text-sm ${
              u.id === active.id ? "bg-sky-900/60" : "bg-slate-800/60"
            }`}
          >
            <span className="text-2xl">{u.icon}</span>
            <div className="min-w-0 flex-1">
              <span className="font-medium">{u.name}</span>
              {u.id === active.id && <span className="ml-2 rounded bg-sky-600 px-1.5 py-0.5 text-xs">使用中</span>}
              <span
                className={`ml-2 rounded px-1.5 py-0.5 text-xs ${
                  u.pw ? "bg-emerald-800 text-emerald-100" : "bg-slate-700 text-slate-300"
                }`}
              >
                {u.pw ? "🔒 パスワードあり" : "パスワードなし"}
              </span>
              <div className="text-xs text-slate-400">
                作成日: {new Date(u.createdAt).toLocaleDateString("ja-JP")}
              </div>
            </div>
            {u.id !== active.id && (
              <>
                <button className={BTN} onClick={() => switchUser(u.id)}>
                  切り替え
                </button>
                {confirmDeleteId === u.id ? (
                  <>
                    <span className="text-xs text-amber-300">このユーザーのデータも全て消えます</span>
                    <button
                      className="rounded bg-red-600 px-2 py-1 text-xs text-white"
                      onClick={() => {
                        deleteUser(u.id);
                        setConfirmDeleteId(null);
                        setNotice(`ユーザー「${u.name}」を削除しました`);
                      }}
                    >
                      本当に削除
                    </button>
                    <button className={BTN2} onClick={() => setConfirmDeleteId(null)}>
                      やめる
                    </button>
                  </>
                ) : (
                  <button
                    className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
                    onClick={() => setConfirmDeleteId(u.id)}
                  >
                    削除
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-400">ユーザーを切り替えると画面が再読み込みされます。</p>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-2 rounded bg-slate-800/60 p-3">
          <div className="text-sm font-semibold">現在のユーザー（{active.name}）の編集</div>
          <label className={LBL}>
            名前
            <input className={IN} value={editName} onChange={(e) => setEditName(e.target.value)} />
          </label>
          <span className={LBL}>アイコン</span>
          {iconPicker(editIcon, setEditIcon)}
          <div>
            <button className={BTN} onClick={saveProfile}>
              保存
            </button>
          </div>
          <button
            className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-600"
            onClick={() => lockNow()}
          >
            🔒 今すぐロック
          </button>
        </div>

        <div className="flex flex-col gap-2 rounded bg-slate-800/60 p-3">
          <div className="text-sm font-semibold">新規ユーザー作成</div>
          <label className={LBL}>
            名前
            <input className={IN} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="例: たろう" />
          </label>
          <span className={LBL}>アイコン</span>
          {iconPicker(newIcon, setNewIcon)}
          <label className={LBL}>
            パスワード（任意）
            <input className={IN} type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          </label>
          <label className={LBL}>
            パスワード確認
            <input className={IN} type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} />
          </label>
          <div>
            <button className={BTN} onClick={() => void create()}>
              作成
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded bg-slate-800/60 p-3">
        <div className="text-sm font-semibold">パスワード管理（現在のユーザー: {active.name}）</div>
        {hasPw && (
          <label className={LBL}>
            現在のパスワード
            <input className={IN} type="password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} />
          </label>
        )}
        <label className={LBL}>
          {hasPw ? "新しいパスワード" : "パスワード"}
          <input className={IN} type="password" value={pwNext} onChange={(e) => setPwNext(e.target.value)} />
        </label>
        <label className={LBL}>
          {hasPw ? "新しいパスワード確認" : "パスワード確認"}
          <input className={IN} type="password" value={pwNext2} onChange={(e) => setPwNext2(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={BTN} onClick={() => void savePassword()}>
            {hasPw ? "パスワードを変更" : "パスワードを設定"}
          </button>
          {hasPw && (
            <button className="rounded bg-red-800 px-3 py-1.5 text-sm text-white hover:bg-red-700" onClick={() => void removePw()}>
              パスワードを解除
            </button>
          )}
        </div>
      </div>

      <div className="rounded bg-slate-800/60 p-3 text-xs leading-relaxed text-slate-300">
        <div className="mb-1 text-sm font-semibold text-slate-100">データの分離について（正直な説明）</div>
        <p>
          <b>ユーザーごとに分離されるもの:</b> OS の設定、インストール済みアプリ、各アプリの保存データ（メモ・ゲームの記録など）、仮想ファイル。
        </p>
        <p>
          <b>分離されないもの:</b> Linux のスナップショット、実フォルダへのアクセス許可（ファイルマネージャーで許可したフォルダ）は全ユーザー共通です。
        </p>
      </div>
    </div>
  );
}

/* ================= 壁紙スタジオ ================= */

type WallKind = "gradient" | "bokeh" | "wave" | "dots";

const GRAD_PRESETS: { name: string; a: string; b: string }[] = [
  { name: "夜空", a: "#0f172a", b: "#0369a1" },
  { name: "夕焼け", a: "#7f1d1d", b: "#f59e0b" },
  { name: "森", a: "#022c22", b: "#16a34a" },
  { name: "桜", a: "#831843", b: "#f472b6" },
  { name: "海", a: "#172554", b: "#06b6d4" },
  { name: "ぶどう", a: "#2e1065", b: "#9333ea" },
];

export function WallpapersApp() {
  const settings = useOsSettings();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [kind, setKind] = useState<WallKind>("gradient");
  const [colorA, setColorA] = useState(GRAD_PRESETS[0].a);
  const [colorB, setColorB] = useState(GRAD_PRESETS[0].b);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width;
    const Hh = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, W, Hh);
    grad.addColorStop(0, colorA);
    grad.addColorStop(1, colorB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, Hh);
    // deterministic pseudo-random so previews are stable per kind/colors
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    if (kind === "bokeh") {
      for (let i = 0; i < 40; i++) {
        const x = rnd() * W;
        const y = rnd() * Hh;
        const r = 8 + rnd() * 42;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(255,255,255,0.35)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === "wave") {
      ctx.lineWidth = 2;
      for (let row = 0; row < 9; row++) {
        ctx.strokeStyle = `rgba(255,255,255,${0.12 + row * 0.05})`;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 6) {
          const y = 40 + row * 55 + Math.sin(x / 70 + row * 1.3) * 22;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (kind === "dots") {
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      for (let y = 24; y < Hh; y += 36) {
        for (let x = 24; x < W; x += 36) {
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  useEffect(draw, [kind, colorA, colorB]);

  const applyCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL("image/jpeg", 0.85);
      updateSettings({ wallpaperImage: url });
      setNotice("壁紙を設定しました");
      setError(null);
    } catch (e) {
      setError(`壁紙の設定に失敗しました: ${errMsg(e)}`);
    }
  };

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError(null);
    try {
      const bmp = await createImageBitmap(f);
      try {
        const scale = Math.min(1, 1280 / bmp.width);
        const w = Math.max(1, Math.round(bmp.width * scale));
        const h = Math.max(1, Math.round(bmp.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas が使えません");
        ctx.drawImage(bmp, 0, 0, w, h);
        updateSettings({ wallpaperImage: canvas.toDataURL("image/jpeg", 0.85) });
        setNotice(`画像「${f.name}」を壁紙に設定しました`);
      } finally {
        bmp.close();
      }
    } catch (err) {
      setError(`画像の読み込みに失敗しました: ${errMsg(err)}`);
    }
  };

  const resetPreset = () => {
    updateSettings({ wallpaperImage: undefined });
    setNotice("プリセット壁紙に戻しました");
  };

  return (
    <div className={ROOT}>
      <div className={H}>🎨 壁紙スタジオ</div>
      <p className="text-sm text-slate-300">
        現在: {settings.wallpaperImage ? "カスタム壁紙が適用中です" : "プリセット壁紙を使用中です"}
      </p>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["gradient", "グラデーション"],
            ["bokeh", "円ボケ"],
            ["wave", "波線"],
            ["dots", "ドット格子"],
          ] as [WallKind, string][]
        ).map(([k, label]) => (
          <button key={k} className={kind === k ? BTN : BTN2} onClick={() => setKind(k)}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={LBL}>
          色1
          <input type="color" value={colorA} onChange={(e) => setColorA(e.target.value)} className="h-9 w-14 rounded bg-slate-800" />
        </label>
        <label className={LBL}>
          色2
          <input type="color" value={colorB} onChange={(e) => setColorB(e.target.value)} className="h-9 w-14 rounded bg-slate-800" />
        </label>
        <div className="flex flex-wrap gap-1">
          {GRAD_PRESETS.map((p) => (
            <button
              key={p.name}
              className="rounded px-2 py-1 text-xs text-white ring-1 ring-white/30"
              style={{ background: `linear-gradient(135deg, ${p.a}, ${p.b})` }}
              onClick={() => {
                setColorA(p.a);
                setColorB(p.b);
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <canvas ref={canvasRef} width={960} height={540} className="w-full max-w-2xl rounded bg-slate-900" />
      <div className="flex flex-wrap gap-2">
        <button className={BTN} onClick={applyCanvas}>
          この壁紙に設定
        </button>
        <button className={BTN2} onClick={() => uploadRef.current?.click()}>
          自分の画像をアップロードして適用
        </button>
        <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onUpload(e)} />
        <button className={BTN2} onClick={resetPreset}>
          プリセット壁紙に戻す
        </button>
      </div>
    </div>
  );
}

/* ================= パスワード金庫 ================= */

interface VaultEntry {
  id: string;
  site: string;
  username: string;
  password: string;
  note: string;
}

interface VaultBlob {
  salt: string;
  iter: number;
  iv: string;
  data: string;
}

const VAULT_KEY = "webos.vault";
const VAULT_ITER = 100_000;

function b64encode(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}
function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveVaultKey(password: string, salt: Uint8Array, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: iter, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptVault(key: CryptoKey, salt: Uint8Array, entries: VaultEntry[]): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(entries));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plain);
  const blob: VaultBlob = {
    salt: b64encode(salt),
    iter: VAULT_ITER,
    iv: b64encode(iv),
    data: b64encode(new Uint8Array(cipher)),
  };
  localStorage.setItem(VAULT_KEY, JSON.stringify(blob));
}

function loadVaultBlob(): VaultBlob | null {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultBlob;
    if (typeof parsed.salt === "string" && typeof parsed.data === "string") return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

export function VaultApp() {
  const [exists] = useState<boolean>(() => loadVaultBlob() !== null);
  const [unlocked, setUnlocked] = useState(false);
  const [entries, setEntries] = useState<VaultEntry[]>([]);
  const [master, setMaster] = useState("");
  const [master2, setMaster2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const saltRef = useRef<Uint8Array | null>(null);

  // エントリ編集フォーム
  const [editId, setEditId] = useState<string | null>(null);
  const [fSite, setFSite] = useState("");
  const [fUser, setFUser] = useState("");
  const [fPass, setFPass] = useState("");
  const [fNote, setFNote] = useState("");

  const persist = async (next: VaultEntry[]) => {
    if (!keyRef.current || !saltRef.current) return;
    await encryptVault(keyRef.current, saltRef.current, next);
    setEntries(next);
  };

  const setup = async () => {
    setError(null);
    if (!master) {
      setError("マスターパスワードを入力してください");
      return;
    }
    if (master !== master2) {
      setError("マスターパスワードが確認用と一致しません");
      return;
    }
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await deriveVaultKey(master, salt, VAULT_ITER);
      keyRef.current = key;
      saltRef.current = salt;
      await encryptVault(key, salt, []);
      setEntries([]);
      setMaster("");
      setMaster2("");
      setUnlocked(true);
      setNotice("金庫を作成しました");
    } catch (e) {
      setError(`金庫の作成に失敗しました: ${errMsg(e)}`);
    }
  };

  const unlock = async () => {
    setError(null);
    const blob = loadVaultBlob();
    if (!blob) {
      setError("金庫データが見つかりません");
      return;
    }
    try {
      const salt = b64decode(blob.salt);
      const key = await deriveVaultKey(master, salt, blob.iter || VAULT_ITER);
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: b64decode(blob.iv) as BufferSource },
        key,
        b64decode(blob.data) as BufferSource,
      );
      const parsed = JSON.parse(new TextDecoder().decode(plain)) as VaultEntry[];
      keyRef.current = key;
      saltRef.current = salt;
      setEntries(Array.isArray(parsed) ? parsed : []);
      setMaster("");
      setUnlocked(true);
      setNotice("ロックを解除しました");
    } catch {
      setError("パスワードが違うか、金庫データが壊れています");
    }
  };

  const lock = () => {
    keyRef.current = null;
    saltRef.current = null;
    setEntries([]);
    setEditId(null);
    setUnlocked(false);
    setNotice("ロックしました");
  };

  const startEdit = (e: VaultEntry | null) => {
    setEditId(e ? e.id : "new");
    setFSite(e?.site ?? "");
    setFUser(e?.username ?? "");
    setFPass(e?.password ?? "");
    setFNote(e?.note ?? "");
  };

  const saveEntry = async () => {
    if (!fSite.trim()) {
      setError("サイト名を入力してください");
      return;
    }
    setError(null);
    const entry: VaultEntry = {
      id: editId && editId !== "new" ? editId : `v-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      site: fSite.trim(),
      username: fUser,
      password: fPass,
      note: fNote,
    };
    const next =
      editId && editId !== "new" ? entries.map((x) => (x.id === entry.id ? entry : x)) : [...entries, entry];
    try {
      await persist(next);
      setEditId(null);
      setNotice("保存しました");
    } catch (e) {
      setError(`保存に失敗しました: ${errMsg(e)}`);
    }
  };

  const deleteEntry = async (id: string) => {
    try {
      await persist(entries.filter((x) => x.id !== id));
      setNotice("削除しました");
    } catch (e) {
      setError(`削除に失敗しました: ${errMsg(e)}`);
    }
  };

  const copyPw = async (entry: VaultEntry) => {
    try {
      await navigator.clipboard.writeText(entry.password);
      setCopiedId(entry.id);
      window.setTimeout(() => setCopiedId((c) => (c === entry.id ? null : c)), 1500);
    } catch {
      setError("クリップボードへのコピーに失敗しました");
    }
  };

  const securityNote = (
    <div className="rounded bg-slate-800/60 p-3 text-xs leading-relaxed text-slate-300">
      金庫の中身はマスターパスワードから作った鍵で暗号化（AES-GCM / PBKDF2-SHA256）して、この端末の中にだけ保存されます。
      平文のパスワードは保存されません。復号できるのはこの端末＋マスターパスワードの組み合わせだけです。
      マスターパスワードを忘れると中身は復元できません。
    </div>
  );

  if (!unlocked) {
    return (
      <div className={ROOT}>
        <div className={H}>🔐 パスワード金庫</div>
        {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
        {notice && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}
        {exists ? (
          <div className="flex max-w-md flex-col gap-2">
            <p className="text-sm text-slate-300">金庫はロック中です。マスターパスワードで解除してください。</p>
            <label className={LBL}>
              マスターパスワード
              <input
                className={IN}
                type="password"
                value={master}
                onChange={(e) => setMaster(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void unlock();
                }}
              />
            </label>
            <div>
              <button className={BTN} onClick={() => void unlock()}>
                ロック解除
              </button>
            </div>
          </div>
        ) : (
          <div className="flex max-w-md flex-col gap-2">
            <p className="text-sm text-slate-300">金庫がまだありません。マスターパスワードを設定して作成してください。</p>
            <label className={LBL}>
              マスターパスワード
              <input className={IN} type="password" value={master} onChange={(e) => setMaster(e.target.value)} />
            </label>
            <label className={LBL}>
              マスターパスワード確認
              <input className={IN} type="password" value={master2} onChange={(e) => setMaster2(e.target.value)} />
            </label>
            <div>
              <button className={BTN} onClick={() => void setup()}>
                金庫を作成
              </button>
            </div>
          </div>
        )}
        {securityNote}
      </div>
    );
  }

  return (
    <div className={ROOT}>
      <div className="flex flex-wrap items-center gap-2">
        <div className={H}>🔐 パスワード金庫</div>
        <button className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-600" onClick={lock}>
          ロックする
        </button>
      </div>
      {error && <div className="rounded bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</div>}
      {notice && <div className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{notice}</div>}

      {entries.length === 0 && editId === null && (
        <p className="text-sm text-slate-400">エントリがまだありません。</p>
      )}
      <div className="flex flex-col gap-1">
        {entries.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-2 rounded bg-slate-800/60 px-2 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{e.site}</div>
              <div className="text-xs text-slate-400">
                ユーザー名: {e.username || "―"}
                {e.note ? ` / メモ: ${e.note}` : ""}
              </div>
            </div>
            <button className={BTN2} onClick={() => void copyPw(e)}>
              {copiedId === e.id ? "コピーしました ✓" : "パスワードをコピー"}
            </button>
            <button className={BTN2} onClick={() => startEdit(e)}>
              編集
            </button>
            <button
              className="rounded bg-red-800 px-2 py-1 text-xs text-white hover:bg-red-700"
              onClick={() => void deleteEntry(e.id)}
            >
              削除
            </button>
          </div>
        ))}
      </div>

      {editId === null ? (
        <div>
          <button className={BTN} onClick={() => startEdit(null)}>
            ＋ エントリを追加
          </button>
        </div>
      ) : (
        <div className="flex max-w-md flex-col gap-2 rounded bg-slate-800/60 p-3">
          <div className="text-sm font-semibold">{editId === "new" ? "エントリ追加" : "エントリ編集"}</div>
          <label className={LBL}>
            サイト
            <input className={IN} value={fSite} onChange={(e) => setFSite(e.target.value)} />
          </label>
          <label className={LBL}>
            ユーザー名
            <input className={IN} value={fUser} onChange={(e) => setFUser(e.target.value)} />
          </label>
          <label className={LBL}>
            パスワード
            <input className={IN} type="text" value={fPass} onChange={(e) => setFPass(e.target.value)} />
          </label>
          <label className={LBL}>
            メモ
            <input className={IN} value={fNote} onChange={(e) => setFNote(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className={BTN} onClick={() => void saveEntry()}>
              保存
            </button>
            <button className={BTN2} onClick={() => setEditId(null)}>
              キャンセル
            </button>
          </div>
        </div>
      )}
      {securityNote}
    </div>
  );
}
