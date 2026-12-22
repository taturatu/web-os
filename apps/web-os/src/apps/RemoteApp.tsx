import { useCallback, useEffect, useRef, useState } from "react";
import RFB from "@novnc/novnc/lib/rfb.js";

import { t } from "../lib/i18n";
import "./i18n/RemoteApp";
import { I18nText } from "../components/I18nText";

/**
 * Remote connection (VNC / SSH) — Wave 4 (2026-12-13).
 *
 * VNC: a real noVNC RFB client. The user supplies a WebSocket URL that
 * relays to their VNC server (websockify etc.) — a browser cannot open
 * a raw TCP VNC connection, so the relay URL is required. Profiles
 * (name + URL) persist in localStorage under webos.remote.*.
 * Passwords are never stored; they are typed into the credentials
 * dialog only when the server asks for them.
 *
 * SSH: a browser cannot speak SSH directly, so this app embeds the
 * user's own WebSSH gateway URL in an iframe tab and states that
 * constraint in the UI. The iframe src is only ever the URL the user
 * typed — no external URL is baked in.
 */

interface Profile {
  id: string;
  name: string;
  url: string;
}

const PROFILES_KEY = "webos.remote.profiles.v1";
const SSH_URL_KEY = "webos.remote.sshUrl.v1";

function loadProfiles(): Profile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Profile[];
    return Array.isArray(parsed) ? parsed.filter((p) => p && p.id && p.url) : [];
  } catch {
    return [];
  }
}

type ConnState = "idle" | "connecting" | "connected" | "failed";

const inputCls =
  "w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-white/10 dark:text-slate-100";
const btnCls =
  "rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50";
const ghostBtnCls =
  "rounded-lg border border-black/15 px-3 py-1.5 text-sm font-medium hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10 disabled:opacity-50";

export default function RemoteApp() {
  const [tab, setTab] = useState<"vnc" | "ssh">("vnc");

  // --- profiles ---
  const [profiles, setProfiles] = useState<Profile[]>(loadProfiles);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const saveProfiles = (next: Profile[]) => {
    setProfiles(next);
    try {
      localStorage.setItem(PROFILES_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };

  const addProfile = () => {
    const n = name.trim();
    const u = url.trim();
    if (!n || !u) {
      setFormError(t("表示名とURLを入力してください"));
      return;
    }
    if (!/^wss?:\/\//i.test(u)) {
      setFormError(t("ws:// または wss:// で始まるURLを入力してください"));
      return;
    }
    setFormError(null);
    saveProfiles([...profiles, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: n, url: u }]);
    setName("");
    setUrl("");
  };

  // --- VNC connection ---
  const screenRef = useRef<HTMLDivElement>(null);
  const rfbRef = useRef<RFB | null>(null);
  const [connState, setConnState] = useState<ConnState>("idle");
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [scale, setScale] = useState(true);
  const [needPassword, setNeedPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const disconnect = useCallback(() => {
    try {
      rfbRef.current?.disconnect();
    } catch {
      /* already gone */
    }
    rfbRef.current = null;
    setConnState("idle");
    setNeedPassword(false);
    setPassword("");
  }, []);

  const connect = useCallback(
    (target: string) => {
      const el = screenRef.current;
      if (!el) return;
      disconnect();
      setActiveUrl(target);
      setConnState("connecting");
      setStatusMsg(null);
      let rfb: RFB;
      try {
        rfb = new RFB(el, target, { wsProtocols: ["binary"] });
      } catch {
        setConnState("failed");
        setStatusMsg(t("接続に失敗しました"));
        return;
      }
      rfb.scaleViewport = scale;
      rfb.focusOnClick = true;
      rfb.addEventListener("connect", () => {
        setConnState("connected");
        setStatusMsg(t("接続しました"));
      });
      rfb.addEventListener("disconnect", (e: CustomEvent) => {
        rfbRef.current = null;
        setNeedPassword(false);
        if (e.detail && (e.detail as { clean?: boolean }).clean) {
          setConnState("idle");
          setStatusMsg(t("切断しました"));
        } else {
          setConnState("failed");
          setStatusMsg(t("接続に失敗しました"));
        }
      });
      rfb.addEventListener("credentialsrequired", () => {
        setNeedPassword(true);
      });
      rfb.addEventListener("securityfailure", () => {
        setConnState("failed");
        setStatusMsg(t("接続に失敗しました"));
      });
      rfbRef.current = rfb;
    },
    [disconnect, scale],
  );

  // Apply scaling toggle to a live session.
  useEffect(() => {
    if (rfbRef.current) rfbRef.current.scaleViewport = scale;
  }, [scale]);

  // Tear the session down when the window closes.
  useEffect(() => disconnect, [disconnect]);

  const submitPassword = () => {
    try {
      rfbRef.current?.sendCredentials({ password });
    } catch {
      /* session gone */
    }
    setPassword("");
    setNeedPassword(false);
  };

  // --- SSH tab ---
  const [sshInput, setSshInput] = useState(() => {
    try {
      return localStorage.getItem(SSH_URL_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [sshSrc, setSshSrc] = useState<string | null>(null);
  const [sshError, setSshError] = useState<string | null>(null);

  const openSsh = () => {
    const u = sshInput.trim();
    if (!/^https:\/\//i.test(u)) {
      setSshError(t("https:// で始まるURLを入力してください"));
      return;
    }
    setSshError(null);
    try {
      localStorage.setItem(SSH_URL_KEY, u);
    } catch {
      /* storage unavailable */
    }
    setSshSrc(u);
  };

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header className="flex items-center gap-2 border-b border-black/10 px-4 py-2.5 dark:border-white/10">
        <h1 className="text-base font-bold">{<I18nText jp={"リモート接続"} />}</h1>
        <div className="ml-auto flex gap-1">
          <button
            type="button"
            onClick={() => setTab("vnc")}
            className={tab === "vnc" ? btnCls : ghostBtnCls}
          >
            {t("VNC接続")}
          </button>
          <button
            type="button"
            onClick={() => setTab("ssh")}
            className={tab === "ssh" ? btnCls : ghostBtnCls}
          >
            {t("SSH（WebSSH）")}
          </button>
        </div>
      </header>

      {tab === "vnc" ? (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <aside className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-b border-black/10 p-4 dark:border-white/10 lg:w-72 lg:border-b-0 lg:border-r">
            <h2 className="text-sm font-semibold">{t("接続プロファイル")}</h2>
            {profiles.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("プロファイルがまだありません。下のフォームから追加してください。")}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {profiles.map((p) => (
                  <li
                    key={p.id}
                    className="rounded-lg border border-black/10 bg-white/70 p-2.5 dark:border-white/10 dark:bg-white/5"
                  >
                    <div className="truncate text-sm font-medium">{p.name}</div>
                    <div className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">{p.url}</div>
                    <div className="mt-2 flex gap-2">
                      <button type="button" className={btnCls} onClick={() => connect(p.url)}>
                        {t("接続")}
                      </button>
                      <button
                        type="button"
                        className={ghostBtnCls}
                        onClick={() => saveProfiles(profiles.filter((x) => x.id !== p.id))}
                      >
                        {t("削除")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">{t("表示名")}</label>
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t("接続先URL（ws:// または wss://）")}
              </label>
              <input
                className={inputCls}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="wss://example.com/websockify"
              />
              {formError && <p className="text-sm text-red-600 dark:text-red-400">{formError}</p>}
              <button type="button" className={btnCls} onClick={addProfile}>
                {t("保存")}
              </button>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t("VNCサーバーへ直接は接続できません。websockify などのWebSocket中継経由のURLを指定してください。")}
              </p>
            </div>
          </aside>

          <section className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-black/10 px-3 py-2 dark:border-white/10">
              <span className="text-sm">
                {connState === "connecting"
                  ? t("接続中…")
                  : connState === "connected"
                    ? t("接続しました")
                    : (statusMsg ?? "")}
              </span>
              <label className="ml-auto flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={scale} onChange={(e) => setScale(e.target.checked)} />
                {t("画面に合わせる")}
              </label>
              <button
                type="button"
                className={ghostBtnCls}
                disabled={!activeUrl || connState === "connecting"}
                onClick={() => activeUrl && connect(activeUrl)}
              >
                {t("再接続")}
              </button>
              <button
                type="button"
                className={ghostBtnCls}
                disabled={connState !== "connected" && connState !== "connecting"}
                onClick={() => {
                  disconnect();
                  setStatusMsg(t("切断しました"));
                }}
              >
                {t("切断")}
              </button>
              <button
                type="button"
                className={ghostBtnCls}
                disabled={connState !== "connected"}
                onClick={() => {
                  try {
                    rfbRef.current?.sendCtrlAltDel();
                  } catch {
                    /* session gone */
                  }
                }}
              >
                {t("Ctrl+Alt+Del を送る")}
              </button>
            </div>
            <div ref={screenRef} className="min-h-0 flex-1 overflow-hidden bg-black" />
          </section>

          {needPassword && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-slate-800">
                <h3 className="text-base font-semibold">{t("パスワードが必要です")}</h3>
                <label className="mt-3 block text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t("パスワード")}
                </label>
                <input
                  type="password"
                  className={inputCls}
                  value={password}
                  autoFocus
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitPassword();
                  }}
                />
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    className={ghostBtnCls}
                    onClick={() => {
                      setNeedPassword(false);
                      disconnect();
                    }}
                  >
                    {t("キャンセル")}
                  </button>
                  <button type="button" className={btnCls} onClick={submitPassword}>
                    {t("送信")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <h2 className="text-sm font-semibold">{t("SSHについて")}</h2>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("ブラウザだけではSSHプロトコルを直接扱えないため、SSH接続には別途WebSSHゲートウェイが必要です。ご自身で用意したゲートウェイのURLを入力すると、このタブ内に表示します。")}
          </p>
          <div className="flex max-w-2xl flex-wrap items-center gap-2">
            <input
              className={`${inputCls} min-w-0 flex-1`}
              value={sshInput}
              onChange={(e) => setSshInput(e.target.value)}
              placeholder={t("ゲートウェイURL（https://…）")}
            />
            <button type="button" className={btnCls} onClick={openSsh}>
              {t("開く")}
            </button>
            {sshSrc && (
              <button type="button" className={ghostBtnCls} onClick={() => setSshSrc(null)}>
                {t("閉じる")}
              </button>
            )}
          </div>
          {sshError && <p className="text-sm text-red-600 dark:text-red-400">{sshError}</p>}
          {sshSrc && (
            <iframe
              title="WebSSH"
              src={sshSrc}
              className="min-h-0 flex-1 rounded-lg border border-black/10 bg-white dark:border-white/10"
              sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
            />
          )}
        </div>
      )}
    </div>
  );
}
