import { useEffect, useRef, useState } from "react";
import { APPS, type AppDef } from "./registry";
import { useWindowManager } from "../wm/WindowManager";
import {
  PINNED_APPS,
  installApp,
  uninstallApp,
  useInstalledApps,
} from "../lib/installedApps";
import { t } from "../lib/i18n";

/** Find an app by id (exact, case-insensitive) or by title (exact, then unique substring). */
function findApp(query: string): AppDef | "ambiguous" | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const byId = APPS.find((a) => a.id.toLowerCase() === q);
  if (byId) return byId;
  const byTitle = APPS.find((a) => a.title.toLowerCase() === q);
  if (byTitle) return byTitle;
  const partial = APPS.filter(
    (a) => a.id.toLowerCase().includes(q) || a.title.toLowerCase().includes(q),
  );
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) return "ambiguous";
  return null;
}

// Tiny pseudo shell over a virtual read-only file system.
const FS: Record<string, Record<string, string>> = {
  "/": {
    "readme.txt": "Welcome to Web OS terminal. Type `help` to list commands.",
    "about.txt": "Web OS: React + Vite on Cloudflare Pages, Wisp relay on Workers.",
  },
  "/home/user": {
    "notes.txt": "The real files live in the File Manager app (Chrome File System Access).",
    "todo.txt": "1. Browse the web\n2. Boot Linux\n3. Play 2048",
  },
};
const DIRS = ["/", "/home", "/home/user", "/etc"];

/** Command names offered by Tab completion (kept in sync with run()). */
const COMMANDS = [
  "help", "ls", "cd", "cat", "pwd", "echo", "date", "whoami", "uname",
  "clear", "about", "history", "version", "ver", "env", "calc", "base",
  "rand", "uuid", "dice", "coin", "now", "sysinfo", "storage", "text",
  "write", "rm", "clearhistory", "apps", "install", "uninstall", "open",
];
const ETC: Record<string, Record<string, string>> = { "/etc": { motd: "Have a nice day." } };
const ALL_FILES: Record<string, Record<string, string>> = { ...FS, ...ETC };

export default function TerminalApp() {
  const wm = useWindowManager();
  const { installed } = useInstalledApps();
  const [lines, setLines] = useState<string[]>([
    "Web OS shell — type `help`",
    "",
  ]);
  const [input, setInput] = useState("");
  const [cwd, setCwd] = useState("/home/user");
  const [history, setHistory] = useState<string[]>([]);
  const histIdx = useRef(-1);
  // B09 additions — new keys only: webos.terminal.*
  const [fontSize, setFontSize] = useState<number>(() => {
    try { return Number(localStorage.getItem("webos.terminal.fontSize") ?? 13) || 13; } catch { return 13; }
  });
  const [theme, setTheme] = useState<string>(() => {
    try { return localStorage.getItem("webos.terminal.theme") ?? "green"; } catch { return "green"; }
  });
  const [custFiles, setCustFiles] = useState<Record<string, string>>(() => {
    try { const p = JSON.parse(localStorage.getItem("webos.terminal.files") ?? "{}") as Record<string, string>; return p && typeof p === "object" ? p : {}; } catch { return {}; }
  });
  const saveCustFiles = (next: Record<string, string>) => {
    setCustFiles(next);
    try { localStorage.setItem("webos.terminal.files", JSON.stringify(next)); } catch { /* ignore */ }
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lines]);

  const resolve = (path: string): string => {
    if (path.startsWith("/")) return path;
    const parts = (cwd + "/" + path).split("/").filter(Boolean);
    const out: string[] = [];
    for (const p of parts) {
      if (p === "..") out.pop();
      else if (p !== ".") out.push(p);
    }
    return "/" + out.join("/");
  };

  const run = (raw: string): string[] => {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const [cmd, ...args] = trimmed.split(/\s+/);
    switch (cmd) {
      case "help":
        return [
          "Commands: help, ls [-l] [dir], cd <dir>, cat <file>, pwd, echo <text>,",
          "date, whoami, uname, clear, about, history, version, env",
          "Tools: calc <expr>, base <num> <from> <to>, rand [min] [max], uuid,",
          "dice [sides], coin, now, sysinfo, storage, text <upper|lower|rev|len> <text>,",
          "Files: write <name> <text> (saved in /home/user), rm <name>, clearhistory",
          "Apps: apps (list + install state), install <app>, uninstall <app>,",
          "open <app> — <app> is an app id or name (see: apps)",
          "Keys: ↑ / ↓ recall command history (also: history), Tab completes commands / paths / app ids",
        ];
      case "history":
        // history state is newest-first and does not yet include this
        // very command (submit() records it after run() returns).
        return [...history].reverse().concat(raw.trim()).map((h, i) => `${String(i + 1).padStart(3)}  ${h}`);
      case "version":
      case "ver":
        return [
          "Web OS shell (terminal) 1.2",
          `${APPS.length} apps in the catalogue, ${installed.length} installed`,
          `cwd: ${cwd}`,
        ];
      case "env":
        return [
          "USER=user",
          "SHELL=webos-sh",
          `PWD=${cwd}`,
          `LANG=${navigator.language}`,
        ];
      case "pwd":
        return [cwd];
      case "whoami":
        return ["user"];
      case "uname":
        return ["WebOS 1.0 browser-kernel x86-wasm"];
      case "date":
        return [new Date().toString()];
      case "echo":
        return [args.join(" ")];
      case "about":
        return ["Web OS — a desktop that lives in your browser tab."];
      case "ls": {
        // `ls -l` gives a long listing with real content sizes (byte
        // length of the stored text) instead of just names.
        const long = args.includes("-l");
        const dirArg = args.find((a) => !a.startsWith("-"));
        const dir = resolve(dirArg ?? ".");
        if (DIRS.includes(dir)) {
          const files = [
            ...Object.keys(ALL_FILES[dir] ?? {}),
            ...(dir === "/home/user" ? Object.keys(custFiles) : []),
          ];
          const subdirs = DIRS.filter(
            (d) => d !== dir && d.startsWith(dir === "/" ? "/" : dir + "/"),
          ).map((d) => d.slice(dir === "/" ? 1 : dir.length + 1).split("/")[0] + "/");
          if (!long) {
            return [[...new Set(subdirs)].join("  "), files.join("  ")].filter(Boolean);
          }
          const contentOf = (name: string): string =>
            dir === "/home/user" && custFiles[name] !== undefined
              ? custFiles[name]
              : (ALL_FILES[dir]?.[name] ?? "");
          return [
            ...[...new Set(subdirs)].map((d) => `dr--      —  ${d}`),
            ...files.map(
              (f) => `-rw-  ${String(new TextEncoder().encode(contentOf(f)).length).padStart(6)} B  ${f}`,
            ),
          ];
        }
        return [`ls: ${dirArg ?? ""}: No such directory`];
      }
      case "cd": {
        const dir = resolve(args[0] ?? "/home/user");
        if (DIRS.includes(dir)) {
          setCwd(dir);
          return [];
        }
        return [`cd: ${args[0]}: No such directory`];
      }
      case "cat": {
        const file = resolve(args[0] ?? "");
        const parent = file.slice(0, file.lastIndexOf("/")) || "/";
        const name = file.slice(file.lastIndexOf("/") + 1);
        const content = parent === "/home/user" && custFiles[name] !== undefined ? custFiles[name] : ALL_FILES[parent]?.[name];
        return content !== undefined ? content.split("\n") : [`cat: ${args[0]}: No such file`];
      }
      case "apps":
        return [
          "ID             TITLE                          STATE",
          ...APPS.map(
            (a) =>
              `${a.id.padEnd(14)} ${a.title.padEnd(30)} ${
                installed.includes(a.id) ? "installed" : "not installed"
              }`,
          ),
        ];
      case "install": {
        if (!args[0]) return ["usage: install <app-id or name> (see: apps)"];
        const found = findApp(args.join(" "));
        if (found === "ambiguous")
          return [`install: '${args.join(" ")}' matches several apps — be specific (see: apps)`];
        if (!found) return [`install: unknown app '${args.join(" ")}' (see: apps)`];
        if (installed.includes(found.id))
          return [`install: ${found.title} (${found.id}) is already installed`];
        installApp(found.id);
        return [`Installed ${found.title} (${found.id}). It now appears on the desktop / Start menu.`];
      }
      case "uninstall": {
        if (!args[0]) return ["usage: uninstall <app-id or name> (see: apps)"];
        const found = findApp(args.join(" "));
        if (found === "ambiguous")
          return [`uninstall: '${args.join(" ")}' matches several apps — be specific (see: apps)`];
        if (!found) return [`uninstall: unknown app '${args.join(" ")}' (see: apps)`];
        if (PINNED_APPS.includes(found.id))
          return [`uninstall: ${found.title} cannot be uninstalled (it is the way back into the store)`];
        if (!installed.includes(found.id))
          return [`uninstall: ${found.title} (${found.id}) is not installed`];
        uninstallApp(found.id);
        return [`Uninstalled ${found.title} (${found.id}). Its saved data was kept.`];
      }
      case "open": {
        if (!args[0]) return ["usage: open <app-id or name> (see: apps)"];
        const found = findApp(args.join(" "));
        if (found === "ambiguous")
          return [`open: '${args.join(" ")}' matches several apps — be specific (see: apps)`];
        if (!found) return [`open: unknown app '${args.join(" ")}' (see: apps)`];
        if (!installed.includes(found.id))
          return [
            `open: ${found.title} (${found.id}) is not installed`,
            `Install it first: install ${found.id}`,
          ];
        wm.openWindow(found.id, found.title, found.icon);
        return [`Opening ${found.title}…`];
      }
      case "calc": {
        const expr = args.join(" ");
        if (!expr || !/^[0-9+\-*/().%\s]+$/.test(expr)) return ["calc: usage: calc <expr> (digits and + - * / % ( ) . only)"];
        try {
          const v = Function(`"use strict"; return (${expr})`)() as unknown;
          return [typeof v === "number" ? String(v) : "calc: not a number"];
        } catch {
          return ["calc: invalid expression"];
        }
      }
      case "base": {
        const [num, from, to] = args;
        const f = Number(from);
        const tt = Number(to);
        if (!num || ![2, 8, 10, 16].includes(f) || ![2, 8, 10, 16].includes(tt)) return ["base: usage: base <num> <from 2|8|10|16> <to 2|8|10|16>"];
        const v = parseInt(num, f);
        return Number.isNaN(v) ? ["base: invalid number for that base"] : [v.toString(tt).toUpperCase()];
      }
      case "rand": {
        const min = args[0] !== undefined ? Number(args[0]) : 0;
        const max = args[1] !== undefined ? Number(args[1]) : 100;
        if (Number.isNaN(min) || Number.isNaN(max) || max < min) return ["rand: usage: rand [min] [max]"];
        return [String(Math.floor(Math.random() * (max - min + 1)) + min)];
      }
      case "uuid":
        return [typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "uuid: unavailable in this browser"];
      case "dice": {
        const sides = args[0] !== undefined ? Number(args[0]) : 6;
        if (!Number.isInteger(sides) || sides < 2) return ["dice: usage: dice [sides>=2]"];
        return [String(Math.floor(Math.random() * sides) + 1)];
      }
      case "coin":
        return [Math.random() < 0.5 ? "heads" : "tails"];
      case "now":
        return [
          `local: ${new Date().toLocaleString("ja-JP")}`,
          `iso:   ${new Date().toISOString()}`,
          `unix:  ${Math.floor(Date.now() / 1000)}`,
          `uptime: ${Math.floor(performance.now() / 1000)}s (this tab)`,
        ];
      case "sysinfo":
        return [
          `apps: ${APPS.length} in catalogue, ${installed.length} installed`,
          `cores: ${navigator.hardwareConcurrency ?? "unknown"}`,
          `lang: ${navigator.language}`,
          `screen: ${window.innerWidth} x ${window.innerHeight} (this window)`,
          `online: ${navigator.onLine}`,
          `ua: ${navigator.userAgent}`,
        ];
      case "storage": {
        let keys = 0;
        let bytes = 0;
        try {
          keys = localStorage.length;
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k) bytes += new TextEncoder().encode(k + (localStorage.getItem(k) ?? "")).length;
          }
        } catch { /* storage unavailable */ }
        return [`localStorage: ${keys} keys, ${(bytes / 1024).toFixed(1)} KB`];
      }
      case "text": {
        const mode = args[0];
        const rest = args.slice(1).join(" ");
        if (mode === "upper") return [rest.toUpperCase()];
        if (mode === "lower") return [rest.toLowerCase()];
        if (mode === "rev") return [[...rest].reverse().join("")];
        if (mode === "len") return [String([...rest].length)];
        return ["text: usage: text <upper|lower|rev|len> <text>"];
      }
      case "write": {
        const name = args[0];
        if (!name || name.includes("/")) return ["write: usage: write <name> <text> (plain file name, saved in /home/user)"];
        saveCustFiles({ ...custFiles, [name]: args.slice(1).join(" ") });
        return [`write: saved ${name} in /home/user (kept across restarts)`];
      }
      case "rm": {
        const name = args[0];
        if (!name || custFiles[name] === undefined) return [`rm: ${name ?? ""}: no such custom file (see: ls /home/user)`];
        const next = { ...custFiles };
        delete next[name];
        saveCustFiles(next);
        return [`rm: removed ${name}`];
      }
      case "clearhistory":
        setHistory([]);
        return ["history cleared"];
      case "clear":
        return ["__CLEAR__"];
      default:
        return [`${cmd}: command not found (try: help)`];
    }
  };

  const execute = (raw: string) => {
    const out = run(raw);
    // Only real commands enter the history (blank Enter presses used
    // to pollute it with empty entries).
    if (raw.trim()) setHistory((h) => [raw, ...h].slice(0, 100));
    histIdx.current = -1;
    if (out.includes("__CLEAR__")) {
      setLines([]);
    } else if (raw.trim()) {
      setLines((l) => [...l, `user@webos:${cwd}$ ${raw}`, ...out]);
    }
  };

  const submit = () => {
    execute(input);
    setInput("");
  };

  /** Tab completion: command names for the first token; directory /
   *  file names after ls/cd/cat; app ids after open/install/uninstall.
   *  A unique match completes in place, several matches complete to
   *  their common prefix and are listed on a second Tab. */
  const complete = () => {
    const parts = input.split(/\s+/);
    const last = parts[parts.length - 1] ?? "";
    let candidates: string[] = [];
    if (parts.length <= 1) {
      candidates = COMMANDS.filter((c) => c.startsWith(last.toLowerCase()));
    } else if (["ls", "cd", "cat"].includes(parts[0])) {
      const slash = last.lastIndexOf("/");
      const dirPart = slash >= 0 ? last.slice(0, slash + 1) : "";
      const base = slash >= 0 ? last.slice(slash + 1) : last;
      const dir = resolve(dirPart || ".");
      if (DIRS.includes(dir)) {
        const names = [
          ...DIRS.filter(
            (d) => d !== dir && d.startsWith(dir === "/" ? "/" : dir + "/"),
          ).map((d) => d.slice(dir === "/" ? 1 : dir.length + 1).split("/")[0] + "/"),
          ...Object.keys(ALL_FILES[dir] ?? {}),
          ...(dir === "/home/user" ? Object.keys(custFiles) : []),
        ];
        candidates = [...new Set(names)]
          .filter((n) => n.toLowerCase().startsWith(base.toLowerCase()))
          .map((n) => dirPart + n);
      }
    } else if (["open", "install", "uninstall"].includes(parts[0])) {
      const q = parts.slice(1).join(" ").toLowerCase();
      candidates = APPS.map((a) => a.id).filter((id) => id.toLowerCase().startsWith(q));
      // Completing the whole argument (not just the last token) here.
      if (candidates.length === 1) {
        setInput(`${parts[0]} ${candidates[0]}`);
        return;
      }
      if (candidates.length > 1) {
        setLines((l) => [...l, `user@webos:${cwd}$ ${input}`, candidates.join("  ")]);
      }
      return;
    }
    if (candidates.length === 0 || last === "") return;
    if (candidates.length === 1) {
      parts[parts.length - 1] = candidates[0];
      setInput(parts.join(" ") + (parts.length <= 1 || candidates[0].endsWith("/") ? "" : " "));
      return;
    }
    // Several matches: extend to the common prefix; list them so the
    // user can see the choices (shell-style).
    let prefix = candidates[0];
    for (const c of candidates.slice(1)) {
      let i = 0;
      while (i < prefix.length && prefix[i] === c[i]) i += 1;
      prefix = prefix.slice(0, i);
    }
    if (prefix.length > last.length) {
      parts[parts.length - 1] = prefix;
      setInput(parts.join(" "));
    } else {
      setLines((l) => [...l, `user@webos:${cwd}$ ${input}`, candidates.join("  ")]);
    }
  };

  const themeCls =
    theme === "amber"
      ? "bg-[#1a1206] text-amber-300"
      : theme === "sky"
        ? "bg-[#0b1622] text-sky-200"
        : "bg-black text-green-300";
  const runQuick = (cmd: string) => {
    // Quick-command chips run the command immediately (they used to
    // only fill the input box, which looked like a dead button).
    execute(cmd);
    inputRef.current?.focus();
  };

  return (
    <div
      className={`flex h-full flex-col font-mono ${themeCls}`}
      style={{ fontSize }}
      onClick={() => inputRef.current?.focus()}
    >
      {/* B09: header bar — cwd/history chips, quick commands, display controls */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/15 px-3 py-2 text-[11px]">
        <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold">webos-sh</span>
        <span className="rounded-full bg-white/10 px-2.5 py-1">{cwd}</span>
        <span className="rounded-full bg-white/10 px-2.5 py-1">{t("履歴 {count} 件", { count: history.length })}</span>
        <span className="mx-1 h-4 w-px bg-white/15" />
        {["help", "apps", "date", "sysinfo", "storage"].map((c) => (
          <button key={c} type="button" className="rounded-full bg-white/10 px-2.5 py-1 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={(e) => { e.stopPropagation(); runQuick(c); }}>
            {c}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1.5">
          <label className="flex items-center gap-1">
            {t("文字")}<select
              value={fontSize}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => { const v = Number(e.target.value); setFontSize(v); try { localStorage.setItem("webos.terminal.fontSize", String(v)); } catch { /* ignore */ } }}
              className="rounded bg-white/10 px-1.5 py-1 outline-none focus:border-sky-300 focus:ring-2 focus:ring-sky-300"
            >
              <option value={11}>11</option>
              <option value={13}>13</option>
              <option value={15}>15</option>
              <option value={18}>18</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            {t("配色")}<select
              value={theme}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => { setTheme(e.target.value); try { localStorage.setItem("webos.terminal.theme", e.target.value); } catch { /* ignore */ } }}
              className="rounded bg-white/10 px-1.5 py-1 outline-none focus:border-sky-300 focus:ring-2 focus:ring-sky-300"
            >
              <option value="green">{t("緑")}</option>
              <option value="amber">{t("琥珀")}</option>
              <option value="sky">{t("青")}</option>
            </select>
          </label>
          <button type="button" className="rounded-full bg-white/10 px-2.5 py-1 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={(e) => { e.stopPropagation(); void navigator.clipboard?.writeText(lines.join("\n")); }}>
            {t("出力をコピー")}</button>
          <button type="button" className="rounded-full bg-white/10 px-2.5 py-1 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={(e) => {
            e.stopPropagation();
            const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = "webos-terminal-log.txt";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
          }}>
            {t("ログを保存")}</button>
          <button type="button" className="rounded-full bg-white/10 px-2.5 py-1 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400" onClick={(e) => { e.stopPropagation(); setLines([]); }}>
            {t("画面を消す")}</button>
        </span>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 leading-relaxed">
        {lines.map((line, i) => (
          <div key={i} className="whitespace-pre-wrap break-all">
            {line || " "}
          </div>
        ))}
        <div className="flex items-center">
          <span className="shrink-0 text-sky-400">user@webos:{cwd}$&nbsp;</span>
          <input
            ref={inputRef}
            autoFocus
            enterKeyHint="send"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent outline-none"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
              if (e.key === "Tab") {
                e.preventDefault();
                complete();
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                const next = Math.min(histIdx.current + 1, history.length - 1);
                if (history[next] !== undefined) {
                  histIdx.current = next;
                  setInput(history[next]);
                }
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                const next = histIdx.current - 1;
                histIdx.current = next;
                setInput(next >= 0 ? history[next] : "");
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
