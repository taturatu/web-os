import { useEffect, useState } from "react";
import {
  WALLPAPERS,
  updateSettings,
  useOsSettings,
  wallpaperOf,
} from "../lib/settings";
import {
  getActiveUser,
  markUnlocked,
  renameUser,
  setUserPassword,
  useUsers,
  userHasPassword,
  verifyUserPassword,
} from "../lib/users";
import {
  fsAccessSupported,
  loadDownloadDirHandle,
  pickAndSaveDownloadDir,
} from "../lib/fsHandles";
import { markOobeDone } from "../lib/oobe";

/**
 * First-run setup wizard (OOBE). Web OS itself plays host: the OS
 * greets the visitor ("はじめまして、Web OS だよ！") and walks them
 * through the essentials in its own voice, while every control writes
 * straight into the real OS machinery — renameUser for the profile,
 * updateSettings for wallpaper / accent, setUserPassword (PBKDF2) for
 * the lock password, and the shared File System Access handle for the
 * download folder. Nothing here is a mock: what you pick is already
 * live behind the wizard (the desktop wallpaper IS the wizard's
 * backdrop).
 *
 * Shown once on a genuine first run (lib/oobe decides), and again
 * whenever the Settings app asks for a re-run (mode="rerun"), where
 * already-configured items present as 設定済み instead of blank forms.
 */

const USER_ICONS = ["😀", "🦊", "🐱", "🐶", "🦁", "🐼", "🚀", "🌸", "⚽", "🎮"];
// Same palette as the Settings app's accent picker.
const ACCENTS = ["#0284c7", "#7c3aed", "#db2777", "#059669", "#d97706", "#dc2626", "#475569"];

const STEPS = ["ようこそ", "プロフィール", "見た目", "パスワード", "保存先", "完了"] as const;

const IN =
  "w-full rounded-xl bg-white/10 px-4 py-3 text-base text-white outline-none ring-1 ring-white/25 placeholder:text-slate-400 focus:bg-white/15 focus:ring-2 focus:ring-white/70";

/** The four-pane window mark — Web OS's "face". */
function FaceMark({ size = 44, animated = false }: { size?: number; animated?: boolean }) {
  const panes = [
    "bg-gradient-to-br from-sky-300 to-sky-500",
    "bg-gradient-to-br from-cyan-300 to-cyan-500",
    "bg-gradient-to-br from-indigo-400 to-indigo-600",
    "bg-gradient-to-br from-violet-400 to-fuchsia-600",
  ];
  const cell = Math.floor(size / 2) - 2;
  return (
    <div
      aria-hidden
      className={`grid shrink-0 grid-cols-2 gap-1 ${animated ? "oobe-bob" : ""}`}
      style={{ width: size, height: size }}
    >
      {panes.map((cls, i) => (
        <div
          key={i}
          className={`rounded-[4px] shadow ${cls} ${animated ? "boot-pane" : ""}`}
          style={{ width: cell, height: cell, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  );
}

/** Speech bubble: the OS talking, with the step's controls below it. */
function Speech({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-2xl bg-white/10 p-2 ring-1 ring-white/20 backdrop-blur">
        <FaceMark size={36} animated />
      </div>
      <div className="relative min-w-0 flex-1 rounded-2xl rounded-tl-md bg-white/10 px-4 py-3 ring-1 ring-white/20 backdrop-blur">
        <span
          aria-hidden
          className="absolute -left-[5px] top-4 h-3 w-3 rotate-45 bg-white/10 ring-1 ring-white/20"
          style={{ clipPath: "polygon(0 0, 0 100%, 100% 100%)" }}
        />
        <h2 className="text-lg font-semibold leading-snug">{title}</h2>
        {children && <div className="mt-1 text-sm leading-relaxed text-slate-300">{children}</div>}
      </div>
    </div>
  );
}

export default function SetupWizard({
  mode,
  onComplete,
}: {
  mode: "first" | "rerun";
  onComplete: () => void;
}) {
  const settings = useOsSettings();
  const wallpaper = wallpaperOf(settings);
  const accent = settings.accent;
  const active = getActiveUser();
  // Reactive view of the registry: renameUser replaces the user
  // record, so previews/summary read the stored values from here
  // (the local input state below is only the text field's content).
  const { active: activeUser } = useUsers();

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<"next" | "prev">("next");

  // Profile (applied live via renameUser).
  const [name, setName] = useState(active.name);
  const [icon, setIcon] = useState(active.icon);

  // Password.
  const [hasPw, setHasPw] = useState(() => userHasPassword(active.id));
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwSetNow, setPwSetNow] = useState(false);
  const [showPwChange, setShowPwChange] = useState(false);

  // Download folder.
  const [folderName, setFolderName] = useState<string | null>(null);
  const [folderError, setFolderError] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadDownloadDirHandle().then((h) => {
      if (alive) setFolderName(h?.name ?? null);
    });
    return () => {
      alive = false;
    };
  }, []);

  const go = (next: number) => {
    setDir(next > step ? "next" : "prev");
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
  };

  const applyName = (value: string, ic: string) => {
    setName(value);
    setIcon(ic);
    renameUser(active.id, value, ic);
  };

  const applyPassword = async () => {
    setPwError("");
    if (hasPw && !(await verifyUserPassword(active.id, pwCurrent))) {
      setPwError("現在のパスワードが違うみたい…もう一度確認してね");
      return;
    }
    if (pw.length < 4) {
      setPwError("パスワードは4文字以上にしてね");
      return;
    }
    if (pw !== pw2) {
      setPwError("確認用のパスワードと一致していないよ");
      return;
    }
    setPwBusy(true);
    try {
      await setUserPassword(active.id, pw);
      setHasPw(true);
      setPwSetNow(true);
      setPw("");
      setPw2("");
      setPwCurrent("");
      setShowPwChange(false);
    } finally {
      setPwBusy(false);
    }
  };

  const pickFolder = async () => {
    setFolderError("");
    setFolderBusy(true);
    try {
      const dirHandle = await pickAndSaveDownloadDir();
      setFolderName(dirHandle.name);
    } catch (e) {
      // Closing the picker is a normal choice, not an error.
      if ((e as DOMException)?.name !== "AbortError") {
        setFolderError("フォルダを選べなかった…もう一度試してみてね");
      }
    } finally {
      setFolderBusy(false);
    }
  };

  const finish = () => {
    markOobeDone();
    // A password typed minutes ago in this wizard is proof enough of
    // knowledge — don't bounce the brand-new user into the lock
    // screen they just came from setting up.
    if (pwSetNow) markUnlocked();
    onComplete();
  };

  const primaryBtn =
    "rounded-xl px-6 py-3 text-base font-semibold text-white shadow-lg transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50";
  const ghostBtn =
    "rounded-xl bg-white/10 px-5 py-3 text-base font-medium text-slate-100 ring-1 ring-white/15 transition hover:bg-white/20 active:scale-[0.98]";
  const card = "rounded-3xl bg-slate-950/55 p-5 ring-1 ring-white/15 backdrop-blur-md sm:p-6";

  return (
    <div className="fixed inset-0 z-[19500] overflow-y-auto text-slate-100 select-none">
      {/* Live wallpaper backdrop — picking a wallpaper in step 3
          re-skins the whole wizard, exactly like the desktop. */}
      <div className={`fixed inset-0 -z-10 ${wallpaper.className}`} aria-hidden />
      {settings.wallpaperImage && (
        <div
          aria-hidden
          className="fixed inset-0 -z-10 bg-cover bg-center"
          style={{ backgroundImage: `url(${settings.wallpaperImage})` }}
        />
      )}
      <div aria-hidden className={`pointer-events-none fixed -left-32 -top-32 -z-10 h-96 w-96 rounded-full blur-3xl ${wallpaper.glowA}`} />
      <div aria-hidden className={`pointer-events-none fixed -bottom-40 right-10 -z-10 h-[28rem] w-[28rem] rounded-full blur-3xl ${wallpaper.glowB}`} />
      <div aria-hidden className="fixed inset-0 -z-10 bg-slate-950/35" />

      <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 py-5 sm:py-8">
        {/* Header: identity + progress */}
        <header className="mb-6">
          <div className="mb-3 flex items-center gap-2.5">
            <FaceMark size={26} />
            <span className="text-sm font-semibold tracking-wide">Web OS セットアップ</span>
            <span className="ml-auto text-xs text-slate-300">
              ステップ {step + 1} / {STEPS.length}：{STEPS[step]}
            </span>
          </div>
          <div className="flex gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <div
                key={s}
                className="h-1.5 flex-1 rounded-full transition-all duration-500"
                style={{
                  backgroundColor: i <= step ? accent : "rgba(255,255,255,0.18)",
                }}
              />
            ))}
          </div>
        </header>

        {/* Step body (keyed for the transition animation) */}
        <main
          key={step}
          className={`flex-1 ${dir === "next" ? "oobe-step-next" : "oobe-step-prev"}`}
        >
          {step === 0 && (
            <div className="flex flex-col items-center pt-4 text-center sm:pt-10">
              <div className="relative mb-6">
                <span className="boot-glow absolute inset-0 -z-10 scale-150 rounded-full bg-sky-500/40 blur-2xl" aria-hidden />
                <FaceMark size={92} animated />
              </div>
              <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
                はじめまして、
                <br className="sm:hidden" />
                Web OS だよ！
              </h1>
              <p className="mt-4 max-w-md text-base leading-relaxed text-slate-200">
                ぼくはブラウザの中で動く OS。アプリもゲームも、ネットも
                Linux も、ぜんぶこの中で動くんだ。
                これから最初の設定をいっしょにやろう。3分くらいで終わるよ。
              </p>
              <div className="mt-8 grid w-full grid-cols-2 gap-2.5 text-left lg:grid-cols-4">
                {[
                  { e: "🖥️", t: "本物っぽいデスクトップ", d: "ウィンドウもタスクバーも" },
                  { e: "🌐", t: "ブラウザ内蔵", d: "サイトも動画もそのまま" },
                  { e: "🎮", t: "アプリ＆ゲーム", d: "200を超えるアプリ入り" },
                  { e: "🔒", t: "しっかり守る", d: "パスワードでロック可能" },
                ].map((f) => (
                  <div key={f.t} className="rounded-2xl bg-white/10 px-3.5 py-3 ring-1 ring-white/15 backdrop-blur">
                    <div className="text-2xl">{f.e}</div>
                    <div className="mt-1.5 text-sm font-semibold leading-tight">{f.t}</div>
                    <div className="mt-0.5 text-xs leading-snug text-slate-300">{f.d}</div>
                  </div>
                ))}
              </div>
              <button
                className={`${primaryBtn} mt-10 w-full sm:w-auto sm:px-12`}
                style={{ backgroundColor: accent }}
                onClick={() => go(1)}
              >
                はじめる
              </button>
              {mode === "first" && (
                <button
                  className="mt-3 text-sm text-slate-300 underline-offset-4 hover:text-white hover:underline"
                  onClick={finish}
                >
                  設定をスキップして始める
                </button>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              <Speech title="まず、きみのことを教えて！">
                ぼくが呼ぶ名前と、アイコンを選んでね。入力すると、その場で OS に反映されるよ。
              </Speech>
              <div className={card}>
                <div className="mb-5 flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/10 text-3xl ring-2 ring-white/25">
                    {activeUser.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xl font-semibold">{activeUser.name}</div>
                    <div className="text-sm text-slate-400">ロック画面やスタートメニューに表示されるよ</div>
                  </div>
                </div>
                <label className="mb-1.5 block text-sm font-medium text-slate-300">名前</label>
                <input
                  className={IN}
                  value={name}
                  onChange={(e) => applyName(e.target.value, icon)}
                  placeholder="例：たつ"
                  maxLength={24}
                  autoFocus
                />
                <label className="mb-1.5 mt-5 block text-sm font-medium text-slate-300">アイコン</label>
                <div className="flex flex-wrap gap-2">
                  {USER_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      aria-label={`アイコン ${ic}`}
                      className={`flex h-12 w-12 items-center justify-center rounded-xl text-2xl transition ${
                        icon === ic ? "bg-white/25 ring-2 ring-white" : "bg-white/10 ring-1 ring-white/15 hover:bg-white/20"
                      }`}
                      onClick={() => applyName(name, ic)}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-xs text-slate-400">あとから「設定」アプリでもいつでも変えられるよ。</p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <Speech title="見た目を決めよう">
                壁紙とテーマ色を選んでみて。後ろの景色がその場で変わるよ — デスクトップもこの見た目になるんだ。
              </Speech>
              <div className={card}>
                <label className="mb-2 block text-sm font-medium text-slate-300">壁紙</label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {WALLPAPERS.map((w) => (
                    <button
                      key={w.id}
                      className={`overflow-hidden rounded-xl text-left ring-2 transition ${
                        settings.wallpaperId === w.id && !settings.wallpaperImage
                          ? "ring-white"
                          : "ring-white/15 hover:ring-white/50"
                      }`}
                      onClick={() => updateSettings({ wallpaperId: w.id })}
                    >
                      <span className={`relative block h-14 ${w.className}`}>
                        <span className={`absolute left-2 top-2 h-5 w-5 rounded-full blur-md ${w.glowA}`} />
                      </span>
                      <span className="block bg-black/45 px-2 py-1.5 text-xs">{w.name}</span>
                    </button>
                  ))}
                </div>
                {settings.wallpaperImage && (
                  <p className="mt-2 text-xs text-amber-200">
                    いまは自分で作った壁紙画像が設定されているよ。プリセットを選ぶとそちらに切り替わるよ。
                  </p>
                )}
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">テーマ色（アクセント）</label>
                <div className="flex flex-wrap gap-2.5">
                  {ACCENTS.map((c) => (
                    <button
                      key={c}
                      aria-label={`テーマ色 ${c}`}
                      className={`h-11 w-11 rounded-full ring-2 ring-offset-2 ring-offset-slate-900 transition ${
                        accent === c ? "ring-white" : "ring-transparent hover:ring-white/40"
                      }`}
                      style={{ backgroundColor: c }}
                      onClick={() => updateSettings({ accent: c })}
                    />
                  ))}
                </div>
                {/* Mini desktop preview: taskbar + window in the chosen accent */}
                <label className="mb-2 mt-6 block text-sm font-medium text-slate-300">プレビュー</label>
                <div className={`relative h-32 overflow-hidden rounded-xl ${wallpaper.className} ring-1 ring-white/20`}>
                  {settings.wallpaperImage && (
                    <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${settings.wallpaperImage})` }} />
                  )}
                  <div className="absolute left-4 top-4 w-40 rounded-lg bg-slate-900/85 shadow-xl ring-1 ring-white/20 backdrop-blur">
                    <div className="flex items-center gap-1.5 border-b border-white/10 px-2.5 py-1.5">
                      <span className="h-2 w-2 rounded-full bg-red-400" />
                      <span className="h-2 w-2 rounded-full bg-amber-300" />
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      <span className="ml-1 text-[10px] text-slate-300">アプリ</span>
                    </div>
                    <div className="px-2.5 py-2 text-[10px] leading-relaxed text-slate-400">
                      こんな感じのデスクトップになるよ
                    </div>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-slate-950/85 px-2.5 py-1.5 backdrop-blur">
                    <span className="flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold text-white" style={{ backgroundColor: accent }}>
                      W
                    </span>
                    <span className="rounded px-2 py-0.5 text-[10px] text-white" style={{ backgroundColor: accent }}>
                      開いているアプリ
                    </span>
                    <span className="ml-auto font-mono text-[10px] text-slate-300">21:30</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <Speech title="合言葉を決める？">
                ロック用のパスワードを設定すると、起動したときに合言葉を聞くようになるよ。
                ハッシュ化して保存するから、ぼくにも中身は分からない仕組みだよ。
              </Speech>
              <div className={card}>
                {hasPw && !showPwChange ? (
                  <div className="flex flex-col items-start gap-3">
                    <div className="flex items-center gap-2.5 text-base">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/25 text-lg ring-1 ring-emerald-300/50">✓</span>
                      <span className="font-semibold">パスワードは設定済みだよ</span>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-300">
                      {pwSetNow
                        ? "さっき設定した合言葉でロックできるよ。そのまま次へ進んで大丈夫。"
                        : "いまの合言葉でロックできるよ。変えたくなったら下のボタンからどうぞ。"}
                    </p>
                    {!pwSetNow && (
                      <button className={ghostBtn} onClick={() => setShowPwChange(true)}>
                        パスワードを変更する
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {hasPw && (
                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-300">現在のパスワード</label>
                        <input
                          className={IN}
                          type="password"
                          value={pwCurrent}
                          onChange={(e) => setPwCurrent(e.target.value)}
                          placeholder="現在のパスワード"
                          autoComplete="current-password"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-300">
                        {hasPw ? "新しいパスワード" : "パスワード"}（4文字以上）
                      </label>
                      <input
                        className={IN}
                        type="password"
                        value={pw}
                        onChange={(e) => setPw(e.target.value)}
                        placeholder="パスワード"
                        autoComplete="new-password"
                        autoFocus={!hasPw}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-slate-300">パスワード（確認）</label>
                      <input
                        className={IN}
                        type="password"
                        value={pw2}
                        onChange={(e) => setPw2(e.target.value)}
                        placeholder="もう一度入力"
                        autoComplete="new-password"
                      />
                    </div>
                    {pwError && (
                      <p className="rounded-lg bg-red-900/60 px-3 py-2 text-sm text-red-100">{pwError}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        className={primaryBtn}
                        style={{ backgroundColor: accent }}
                        disabled={pwBusy}
                        onClick={() => void applyPassword()}
                      >
                        {pwBusy ? "設定中…" : hasPw ? "パスワードを変更" : "パスワードを設定"}
                      </button>
                      {hasPw && (
                        <button className={ghostBtn} onClick={() => setShowPwChange(false)}>
                          やめる
                        </button>
                      )}
                    </div>
                    {!hasPw && (
                      <p className="text-xs leading-relaxed text-slate-400">
                        今は決めなくても大丈夫。「次へ」で進めばスキップになるし、あとから「設定」アプリでも作れるよ。
                        忘れると初期化が必要になるから、覚えられる合言葉にしてね。
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="flex flex-col gap-4">
              <Speech title="ダウンロードの置き場所を決めよう">
                ブラウザでダウンロードしたファイルは、選んだフォルダと Web OS
                の中のファイル置き場の両方に保存されるよ。
              </Speech>
              <div className={card}>
                {!fsAccessSupported ? (
                  <div className="flex flex-col gap-2 text-sm leading-relaxed text-slate-200">
                    <p>
                      このブラウザはフォルダを選ぶ機能（File System Access API）に対応していないみたい。
                      ダウンロードはブラウザ標準の保存先と、Web OS 内のファイル置き場に保存されるよ。
                    </p>
                    <p className="text-slate-400">
                      Chrome や Edge で開くと、ここで自分のフォルダを選べるようになるよ。あとからでも設定できるから、このまま進んで大丈夫。
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
                      <span className="text-3xl">📁</span>
                      <div className="min-w-0">
                        <div className="text-xs text-slate-400">いまの保存先フォルダ</div>
                        <div className="truncate text-base font-semibold">
                          {folderName ?? "まだ選んでいないよ"}
                        </div>
                      </div>
                    </div>
                    {folderError && (
                      <p className="rounded-lg bg-red-900/60 px-3 py-2 text-sm text-red-100">{folderError}</p>
                    )}
                    <div>
                      <button
                        className={primaryBtn}
                        style={{ backgroundColor: accent }}
                        disabled={folderBusy}
                        onClick={() => void pickFolder()}
                      >
                        {folderBusy ? "選択中…" : folderName ? "フォルダを選び直す" : "フォルダを選ぶ"}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-400">
                      選んだフォルダへの保存許可はブラウザが管理するよ。あとからファイルマネージャーやブラウザの設定でも変更できるよ。
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="flex flex-col items-center gap-4 pt-2 sm:pt-6">
              <div className="oobe-pop">
                <FaceMark size={72} animated />
              </div>
              <Speech title="じゅんび完了！">
                これで準備はばっちり。デスクトップで待ってるね — 楽しんでいって！
              </Speech>
              <div className={`${card} w-full`}>
                <dl className="flex flex-col divide-y divide-white/10 text-sm">
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">ユーザー</dt>
                    <dd className="flex min-w-0 items-center gap-2 font-medium">
                      <span className="text-xl">{activeUser.icon}</span>
                      <span className="truncate">{activeUser.name}</span>
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">壁紙</dt>
                    <dd className="flex min-w-0 items-center gap-2 font-medium">
                      <span className={`h-5 w-9 shrink-0 rounded ${wallpaper.className} ring-1 ring-white/25`} />
                      <span className="truncate">{settings.wallpaperImage ? "カスタム画像" : wallpaper.name}</span>
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">テーマ色</dt>
                    <dd className="flex items-center gap-2 font-medium">
                      <span className="h-5 w-5 rounded-full ring-1 ring-white/40" style={{ backgroundColor: accent }} />
                      {accent}
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">パスワード</dt>
                    <dd className="font-medium">
                      {hasPw ? "設定済み（ロックできるよ）" : "なし（あとから設定できるよ）"}
                    </dd>
                  </div>
                  <div className="flex items-center gap-3 py-2.5">
                    <dt className="w-24 shrink-0 text-slate-400">保存先</dt>
                    <dd className="min-w-0 truncate font-medium">
                      {folderName ? `フォルダ「${folderName}」＋ Web OS 内` : "ブラウザ標準の保存先 ＋ Web OS 内"}
                    </dd>
                  </div>
                </dl>
              </div>
              <button
                className={`${primaryBtn} mt-2 w-full py-4 text-lg sm:w-auto sm:px-14`}
                style={{ backgroundColor: accent }}
                onClick={finish}
              >
                使い始める
              </button>
            </div>
          )}
        </main>

        {/* Footer navigation (welcome and finish carry their own CTAs) */}
        {step > 0 && step < STEPS.length - 1 && (
          <footer className="mt-6 flex items-center gap-3">
            <button className={ghostBtn} onClick={() => go(step - 1)}>
              もどる
            </button>
            <div className="flex-1" />
            <button
              className="px-2 py-3 text-base text-slate-300 underline-offset-4 transition hover:text-white hover:underline"
              onClick={() => go(step + 1)}
            >
              スキップ
            </button>
            <button
              className={primaryBtn}
              style={{ backgroundColor: accent }}
              onClick={() => go(step + 1)}
            >
              次へ
            </button>
          </footer>
        )}
        {step === STEPS.length - 1 && (
          <footer className="mt-6">
            <button className={ghostBtn} onClick={() => go(step - 1)}>
              もどる
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
