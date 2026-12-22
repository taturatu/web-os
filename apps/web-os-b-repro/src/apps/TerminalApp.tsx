import { useEffect, useRef, useState } from "react";
import { APPS, type AppDef } from "./registry";
import { useWindowManager } from "../wm/WindowManager";
import {
  PINNED_APPS,
  installApp,
  uninstallApp,
  useInstalledApps,
} from "../lib/installedApps";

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
          "Commands: help, ls [dir], cd <dir>, cat <file>, pwd, echo <text>,",
          "date, whoami, uname, clear, about",
          "Apps: apps (list + install state), install <app>, uninstall <app>,",
          "open <app> — <app> is an app id or name (see: apps)",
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
        const dir = resolve(args[0] ?? ".");
        if (DIRS.includes(dir)) {
          const files = Object.keys(ALL_FILES[dir] ?? {});
          const subdirs = DIRS.filter(
            (d) => d !== dir && d.startsWith(dir === "/" ? "/" : dir + "/"),
          ).map((d) => d.slice(dir === "/" ? 1 : dir.length + 1).split("/")[0] + "/");
          return [[...new Set(subdirs)].join("  "), files.join("  ")].filter(Boolean);
        }
        return [`ls: ${args[0]}: No such directory`];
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
        const content = ALL_FILES[parent]?.[name];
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
      case "clear":
        return ["__CLEAR__"];
      default:
        return [`${cmd}: command not found (try: help)`];
    }
  };

  const submit = () => {
    const out = run(input);
    setHistory((h) => [input, ...h].slice(0, 100));
    histIdx.current = -1;
    if (out.includes("__CLEAR__")) {
      setLines([]);
    } else {
      setLines((l) => [...l, `user@webos:${cwd}$ ${input}`, ...out]);
    }
    setInput("");
  };

  return (
    <div
      className="flex h-full flex-col bg-black font-mono text-[13px] text-green-300"
      onClick={() => inputRef.current?.focus()}
    >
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
