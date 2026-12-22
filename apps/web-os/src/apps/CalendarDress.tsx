import { Fragment, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";

/**
 * Per-OS calendar dresses (2026-12-09). CalendarApp owns all data
 * and behaviour (memos in webos.calendar.v1, recurring rules,
 * rule-based Japanese holidays, search, week/month lists); these
 * components only present it, each in its shell theme's real
 * Calendar app layout:
 *   iphone  -> iOS Calendar (white, red today circle, list below)
 *   ios     -> iPad Calendar (sidebar + big month)
 *   macos   -> macOS Calendar (sidebar mini-month, events in cells)
 *   win*    -> Windows Calendar (Fluent sidebar agenda)
 *   ubuntu  -> GNOME Calendar (header bar, week numbers, agenda)
 *   android / androidtab / chromeos -> Google Calendar (Material)
 * Nothing renders data the model does not have — no fake calendar
 * accounts or categories anywhere.
 */

export interface CalMemoItem {
  time: string;
  text: string;
}
export interface CalRule {
  id: number;
  kind: "weekly" | "monthly";
  weekday: number;
  day: number;
  time: string;
  text: string;
}
export interface CalCell {
  key: string;
  d: number;
  inMonth: boolean;
}

export interface CalendarModel {
  view: { y: number; m: number };
  todayKey: string;
  today: Date;
  selected: string;
  cells: CalCell[];
  weekLabels: string[];
  weekStart: number;
  onMove: (delta: number) => void;
  onSetViewY: (y: number) => void;
  onSetViewM: (m: number) => void;
  onJumpTo: (key: string) => void;
  onSelectCell: (c: CalCell) => void;
  onToggleWeekStart: () => void;
  holidayOf: (key: string) => string | undefined;
  marks: (key: string) => { memo: boolean; rule: boolean };
  dayMemos: CalMemoItem[];
  dayRules: CalRule[];
  selectedHoliday?: string;
  draftTime: string;
  onSetDraftTime: (v: string) => void;
  draftText: string;
  onSetDraftText: (v: string) => void;
  editIdx: number | null;
  onAddMemo: () => void;
  onRemoveMemo: (i: number) => void;
  onStartEdit: (i: number) => void;
  onCancelEdit: () => void;
  recurKind: "weekly" | "monthly";
  onSetRecurKind: (v: "weekly" | "monthly") => void;
  onAddRule: () => void;
  onRemoveRule: (id: number) => void;
  copyDest: string;
  onSetCopyDest: (v: string) => void;
  onCopyDayTo: () => void;
  copied: string;
  query: string;
  onSetQuery: (v: string) => void;
  searchResults: { key: string; item: CalMemoItem }[];
  weekMemos: { key: string; items: CalMemoItem[]; rules: CalRule[] }[];
  monthMemos: { key: string; item: CalMemoItem }[];
  onCopyMonth: () => void;
  holidayEntries: [string, string][];
  onTouchStart: (x: number) => void;
  onTouchEnd: (x: number) => void;
}

type Skin = "ios" | "ipad" | "mac" | "google" | "win" | "gnome";

function monthTitle(m: CalendarModel): string {
  return `${m.view.y}${t("年")}${m.view.m + 1}${t("月")}`;
}

function isoWeekOf(key: string): number {
  const [y, mo, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  const dayNum = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const fDay = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - fDay + 3);
  return 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000));
}

/* ---------------- month grid ---------------- */

function MonthGrid({ m, skin, weekNumbers = false }: { m: CalendarModel; skin: Skin; weekNumbers?: boolean }) {
  const headCls =
    skin === "ios" || skin === "ipad"
      ? "text-[13px] font-medium"
      : skin === "google"
        ? "text-[11px] font-medium tracking-wide"
        : skin === "gnome"
          ? "text-[13px] font-bold"
          : "text-xs font-medium";
  const cellBase =
    skin === "mac" || skin === "ipad"
      ? "relative flex min-h-[74px] flex-col items-start gap-0.5 border-black/[0.05] px-1.5 py-1 text-left [&:not(:nth-child(7n))]:border-r border-t"
      : skin === "win"
        ? "relative flex min-h-12 flex-col items-center justify-start border-t border-black/[0.05] px-0.5 pt-1.5"
        : skin === "gnome"
          ? "relative flex min-h-11 flex-col items-center justify-start px-0.5 pt-1"
          : "relative flex min-h-11 flex-col items-center justify-start px-0.5 pt-1";
  const numCls = (c: CalCell, isToday: boolean, isSel: boolean, holiday: string | undefined): string => {
    const base = "flex h-7 w-7 items-center justify-center rounded-full text-[15px] leading-none";
    if (skin === "ios" || skin === "ipad") {
      if (isToday) return `${base} bg-[#ff3b30] font-semibold text-white`;
      if (isSel) return `${base} bg-[#e9e9ee] font-medium text-black`;
      return `${base} ${holiday ? "font-medium text-[#ff3b30]" : "text-[#1c1c1e]"} ${c.inMonth ? "" : "opacity-35"}`;
    }
    if (skin === "google") {
      if (isToday) return `${base} bg-[#0b57d0] text-[13px] font-medium text-white`;
      if (isSel) return `${base} bg-[#c2e7ff] text-[13px] font-medium text-[#001d35]`;
      return `${base} text-[13px] ${holiday ? "font-medium text-[#b3261e]" : "text-[#1f1f1f]"} ${c.inMonth ? "" : "opacity-35"}`;
    }
    if (skin === "win") {
      if (isToday) return `${base} bg-[#0067c0] font-semibold text-white`;
      if (isSel) return `${base} bg-[#0067c0]/15 font-medium text-[#0067c0]`;
      return `${base} ${holiday ? "font-medium text-[#c42b1c]" : "text-[#1b1b1b]"} ${c.inMonth ? "" : "opacity-35"}`;
    }
    if (skin === "gnome") {
      if (isToday) return `${base} bg-[#3584e4] font-bold text-white`;
      if (isSel) return `${base} bg-[#3584e4]/15 font-medium`;
      return `${base} ${holiday ? "font-medium text-[#c01c28]" : "text-[#2e3436]"} ${c.inMonth ? "" : "opacity-35"}`;
    }
    // mac
    if (isToday) return `${base} bg-[#ff3b30] font-semibold text-white`;
    if (isSel) return `${base} bg-[#0a84ff]/15 font-medium`;
    return `${base} ${holiday ? "font-medium text-[#ff3b30]" : "text-[#1d1d1f]"} ${c.inMonth ? "" : "opacity-35"}`;
  };
  const rows: CalCell[][] = [];
  for (let i = 0; i < m.cells.length; i += 7) rows.push(m.cells.slice(i, i + 7));
  const firstMemoText = (key: string): string | null => {
    const hit = m.monthMemos.find((x) => x.key === key);
    return hit ? hit.item.text : null;
  };
  return (
    <div>
      <div className={`grid ${weekNumbers ? "grid-cols-[2rem_repeat(7,1fr)]" : "grid-cols-7"} gap-0 text-center`}>
        {weekNumbers && <div />}
        {m.weekLabels.map((w, i) => {
          const dow = (m.weekStart + i) % 7;
          return (
            <div key={i} className={`${headCls} py-1 ${dow === 0 ? "text-[#e03131]" : dow === 6 ? "text-[#1971c2]" : skin === "google" ? "text-[#444746]" : "text-slate-500"}`}>
              {t(w)}
            </div>
          );
        })}
      </div>
      <div className={`grid ${weekNumbers ? "grid-cols-[2rem_repeat(7,1fr)]" : "grid-cols-7"} gap-0`}>
        {rows.map((row, ri) => (
          <Fragment key={`row${ri}`}>
            {weekNumbers && (
              <div className="flex items-start justify-center pt-1.5 text-[11px] text-slate-400">
                {isoWeekOf(row[0].key)}
              </div>
            )}
            {row.map((c) => {
              const isToday = c.key === m.todayKey;
              const isSel = c.key === m.selected;
              const holiday = m.holidayOf(c.key);
              const mk = m.marks(c.key);
              const memoText = skin === "mac" || skin === "ipad" ? firstMemoText(c.key) : null;
              return (
                <button
                  key={c.key}
                  className={`${cellBase} ${skin === "win" && isSel ? "bg-[#0067c0]/[0.06]" : ""} ${skin === "mac" || skin === "ipad" ? "hover:bg-black/[0.03]" : "hover:bg-black/[0.04]"} rounded-none`}
                  onClick={() => m.onSelectCell(c)}
                  title={holiday ? t(holiday) : undefined}
                >
                  <span className={skin === "mac" || skin === "ipad" ? numCls(c, isToday, isSel, holiday) + " self-end" : numCls(c, isToday, isSel, holiday)}>
                    {c.d}
                  </span>
                  {(skin === "ios" || skin === "ipad") && holiday && (
                    <span className="w-full truncate text-center text-[8px] leading-tight text-[#ff3b30]">{t(holiday)}</span>
                  )}
                  {(skin === "mac" || skin === "ipad") && holiday && (
                    <span className="w-full truncate text-left text-[9px] leading-tight text-[#ff3b30]">{t(holiday)}</span>
                  )}
                  {(skin === "mac" || skin === "ipad") && memoText && (
                    <span className="w-full truncate rounded bg-[#0a84ff]/15 px-1 text-left text-[9px] leading-tight text-[#0a5fc0]">
                      {memoText}
                    </span>
                  )}
                  {(mk.memo || mk.rule) && skin !== "mac" && skin !== "ipad" && (
                    <span className="absolute bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5">
                      {mk.memo && <span className={`h-1.5 w-1.5 rounded-full ${skin === "google" ? "bg-[#0b57d0]" : skin === "ios" ? "bg-[#8e8e93]" : "bg-amber-500"}`} />}
                      {mk.rule && <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />}
                    </span>
                  )}
                  {skin === "ios" && holiday && <span className="sr-only">{t(holiday)}</span>}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/* ---------------- day panel (memos of the selected day) ---------------- */

function DayPanel({ m, skin }: { m: CalendarModel; skin: Skin }) {
  const titleCls =
    skin === "ios" || skin === "ipad" || skin === "mac"
      ? "text-[15px] font-semibold text-[#1c1c1e]"
      : skin === "google"
        ? "text-sm font-medium text-[#1f1f1f]"
        : skin === "win"
          ? "text-sm font-semibold text-[#1b1b1b]"
          : "text-sm font-bold text-[#2e3436]";
  const rowCls =
    skin === "google"
      ? "flex items-center gap-2 rounded-xl bg-[#f0f4f9] px-3 py-2 text-sm"
      : skin === "win"
        ? "flex items-center gap-2 rounded-md border border-black/[0.05] bg-white px-3 py-2 text-sm shadow-sm"
        : "flex items-center gap-2 rounded-lg bg-black/[0.04] px-3 py-2 text-sm";
  const inputCls =
    skin === "google"
      ? "rounded-full bg-[#f0f4f9] px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:ring-2 focus:ring-[#0b57d0]"
      : skin === "win"
        ? "rounded-md border border-black/10 bg-white px-2 py-2 text-sm outline-none focus:border-[#0067c0]"
        : "rounded-lg border border-black/10 bg-white px-2 py-2 text-sm outline-none";
  const primaryBtn =
    skin === "google"
      ? "shrink-0 rounded-full bg-[#0b57d0] px-4 py-2 text-sm font-medium text-white hover:bg-[#0842a0] disabled:opacity-40"
      : skin === "win"
        ? "shrink-0 rounded-md bg-[#0067c0] px-4 py-2 text-sm text-white hover:bg-[#005da6] disabled:opacity-40"
        : skin === "gnome"
          ? "shrink-0 rounded-full bg-[#3584e4] px-4 py-2 text-sm font-medium text-white hover:bg-[#2f76cc] disabled:opacity-40"
          : "shrink-0 rounded-full bg-[#0071e3] px-4 py-2 text-sm font-medium text-white hover:bg-[#0060c9] disabled:opacity-40";
  const iconBtn = "shrink-0 rounded px-1.5 text-xs text-slate-500 hover:bg-black/[0.06]";
  return (
    <div>
      <div className={`${titleCls} mb-2 flex flex-wrap items-center gap-2`}>
        <span>
          {m.selected} {t("の予定")}
        </span>
        {m.selectedHoliday && <span className="font-semibold text-[#e03131]">🎌 {t(m.selectedHoliday)}</span>}
      </div>
      {m.dayMemos.length > 0 && (
        <ul className="mb-2 flex max-h-32 flex-col gap-1 overflow-y-auto">
          {m.dayMemos.map((item, i) => (
            <li key={i} className={rowCls}>
              {item.time && <span className="shrink-0 font-mono text-xs text-[#0b57d0]">{item.time}</span>}
              <span className="min-w-0 flex-1 break-words">{item.text}</span>
              <button className={iconBtn} onClick={() => m.onStartEdit(i)} title={t("編集")}>
                <LucideGlyph name="pencil" size={13} />
              </button>
              <button className={iconBtn} onClick={() => m.onRemoveMemo(i)} title={t("削除")}>
                <LucideGlyph name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {m.dayRules.length > 0 && (
        <ul className="mb-2 flex flex-col gap-1">
          {m.dayRules.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-lg bg-violet-500/10 px-3 py-2 text-sm">
              <span className="shrink-0 rounded bg-violet-500/30 px-1.5 py-0.5 text-[10px]">{r.kind === "weekly" ? t("毎週") : t("毎月")}</span>
              {r.time && <span className="shrink-0 font-mono text-xs text-[#0b57d0]">{r.time}</span>}
              <span className="min-w-0 flex-1 break-words">{r.text}</span>
              <button className={iconBtn} onClick={() => m.onRemoveRule(r.id)} title={t("繰り返しを削除")}>
                <LucideGlyph name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {m.dayMemos.length === 0 && m.dayRules.length === 0 && (
        <p className="mb-2 text-sm text-slate-400">{t("この日の予定はありません")}</p>
      )}
      <div className="flex gap-1.5">
        <input type="time" value={m.draftTime} onChange={(e) => m.onSetDraftTime(e.target.value)} className={`${inputCls} w-28 shrink-0`} />
        <input
          value={m.draftText}
          onChange={(e) => m.onSetDraftText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") m.onAddMemo();
          }}
          placeholder={t("予定を書いて追加…")}
          className={`${inputCls} min-w-0 flex-1`}
        />
        <button className={primaryBtn} onClick={m.onAddMemo} disabled={!m.draftText.trim()}>
          {m.editIdx !== null ? t("保存") : t("追加")}
        </button>
        {m.editIdx !== null && (
          <button className="shrink-0 rounded-full bg-black/[0.06] px-3 py-2 text-sm" onClick={m.onCancelEdit}>
            {t("キャンセル")}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <span>{t("繰り返しとして追加：")}</span>
        <select className="rounded bg-black/[0.05] px-1.5 py-1" value={m.recurKind} onChange={(e) => m.onSetRecurKind(e.target.value as "weekly" | "monthly")}>
          <option value="weekly">{t("毎週この曜日")}</option>
          <option value="monthly">{t("毎月この日")}</option>
        </select>
        <button className="rounded-full bg-violet-600 px-2.5 py-1 text-white disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-300" disabled={!m.draftText.trim()} onClick={m.onAddRule}>
          {t("繰り返し追加")}
        </button>
        <span className="ml-2">{t("この日の予定をコピー：")}</span>
        <input type="date" className="rounded bg-black/[0.05] px-1.5 py-1" value={m.copyDest} onChange={(e) => m.onSetCopyDest(e.target.value)} />
        <button className="rounded-full bg-black/[0.06] px-2.5 py-1 disabled:opacity-40" disabled={!m.copyDest || m.dayMemos.length === 0} onClick={m.onCopyDayTo}>
          {t("コピー")}
        </button>
        {m.copied && <span className="text-emerald-600">{m.copied}</span>}
      </div>
    </div>
  );
}

/* ---------------- tools (search / week / month / holidays) ---------------- */

function ToolsPanel({ m, skin }: { m: CalendarModel; skin: Skin }) {
  const head = "mb-1.5 text-xs font-semibold text-slate-500";
  const inputCls =
    skin === "google"
      ? "w-full rounded-full bg-[#f0f4f9] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#0b57d0]"
      : "w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm outline-none";
  const rowBtn = "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-black/[0.05]";
  return (
    <div className="flex flex-col gap-4">
      <div>
        <input value={m.query} onChange={(e) => m.onSetQuery(e.target.value)} placeholder={t("予定を検索…")} className={inputCls} />
        {m.query.trim() && (
          <ul className="mt-2 flex flex-col gap-0.5">
            {m.searchResults.map(({ key, item }, i) => (
              <li key={i}>
                <button className={rowBtn} onClick={() => m.onJumpTo(key)}>
                  <span className="shrink-0 text-xs text-slate-400">{key}</span>
                  {item.time && <span className="shrink-0 font-mono text-xs text-[#0b57d0]">{item.time}</span>}
                  <span className="min-w-0 flex-1 truncate">{item.text}</span>
                </button>
              </li>
            ))}
            {m.searchResults.length === 0 && <li className="text-sm text-slate-400">{t("見つかりませんでした")}</li>}
          </ul>
        )}
      </div>
      <div>
        <div className={head}>{t("今週の予定")}</div>
        <ul className="flex flex-col gap-0.5 text-sm">
          {m.weekMemos.map(({ key, items, rules: wr }) => (
            <li key={key} className="flex gap-2 rounded-lg px-2 py-1 hover:bg-black/[0.04]">
              <button className="shrink-0 text-xs font-medium text-[#0b57d0]" onClick={() => m.onJumpTo(key)}>
                {key.slice(5)}
              </button>
              <span className="min-w-0 flex-1 truncate">
                {items.length === 0 && wr.length === 0 ? (
                  <span className="text-slate-400">—</span>
                ) : (
                  [...items.map((it) => it.text), ...wr.map((it) => it.text)].join("、")
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className={head}>
            {m.view.y}
            {t("年")}
            {m.view.m + 1}
            {t("月の予定一覧")}
          </span>
          {m.monthMemos.length > 0 && (
            <button className="text-xs text-[#0b57d0]" onClick={m.onCopyMonth}>
              {t("一覧をコピー")}
            </button>
          )}
        </div>
        {m.monthMemos.length === 0 && <p className="text-sm text-slate-400">{t("この月の予定はありません")}</p>}
        <ul className="flex max-h-44 flex-col gap-0.5 overflow-y-auto text-sm">
          {m.monthMemos.map(({ key, item }, i) => (
            <li key={i}>
              <button className={rowBtn} onClick={() => m.onJumpTo(key)}>
                <span className="shrink-0 text-xs text-slate-400">{key.slice(5)}</span>
                {item.time && <span className="shrink-0 font-mono text-xs text-[#0b57d0]">{item.time}</span>}
                <span className="min-w-0 flex-1 truncate">{item.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <details>
        <summary className="cursor-pointer text-xs font-semibold text-slate-500">
          {m.view.y}
          {t("年の祝日一覧")}
        </summary>
        <div className="mt-2 flex flex-wrap gap-1">
          {m.holidayEntries.map(([k, name]) => (
            <button key={k} className="rounded-full bg-black/[0.05] px-2 py-1 text-xs hover:bg-black/[0.09]" onClick={() => m.onJumpTo(k)}>
              {k.slice(5)} {t(name)}
            </button>
          ))}
        </div>
      </details>
      <button className="self-start rounded-full bg-black/[0.05] px-3 py-1.5 text-xs" onClick={m.onToggleWeekStart}>
        {m.weekStart === 0 ? t("週の開始：日曜") : t("週の開始：月曜")}
      </button>
    </div>
  );
}

/* ---------------- headers ---------------- */

function NavHeader({ m, skin }: { m: CalendarModel; skin: Skin }) {
  const arrow =
    skin === "ios" || skin === "ipad" || skin === "mac"
      ? "flex h-8 w-8 items-center justify-center rounded-full text-lg text-[#ff3b30] hover:bg-black/[0.05]"
      : skin === "google"
        ? "flex h-9 w-9 items-center justify-center rounded-full text-lg text-[#444746] hover:bg-black/[0.05]"
        : "flex h-8 w-8 items-center justify-center rounded-md text-lg hover:bg-black/[0.05]";
  const titleCls =
    skin === "ios" || skin === "ipad"
      ? "text-[22px] font-bold text-[#1c1c1e]"
      : skin === "google"
        ? "text-xl text-[#1f1f1f]"
        : skin === "win"
          ? "text-xl font-semibold text-[#1b1b1b]"
          : "text-lg font-bold text-[#2e3436]";
  const todayBtn =
    skin === "google"
      ? "rounded-full border border-black/15 px-3.5 py-1.5 text-sm font-medium hover:bg-black/[0.04]"
      : skin === "win"
        ? "rounded-md bg-[#0067c0] px-3 py-1.5 text-sm text-white hover:bg-[#005da6]"
        : "rounded-full bg-black/[0.05] px-3.5 py-1.5 text-sm font-medium hover:bg-black/[0.08]";
  const selCls = "rounded bg-black/[0.05] px-1.5 py-1 text-sm outline-none";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className={arrow} onClick={() => m.onMove(-1)} aria-label="prev">
        ‹
      </button>
      <span className={titleCls}>{monthTitle(m)}</span>
      <button className={arrow} onClick={() => m.onMove(1)} aria-label="next">
        ›
      </button>
      <span className="ml-auto flex items-center gap-1.5">
        <select className={selCls} value={m.view.y} onChange={(e) => m.onSetViewY(parseInt(e.target.value))}>
          {Array.from({ length: 21 }, (_, i) => m.today.getFullYear() - 5 + i).map((y) => (
            <option key={y} value={y}>
              {y}
              {t("年")}
            </option>
          ))}
        </select>
        <select className={selCls} value={m.view.m} onChange={(e) => m.onSetViewM(parseInt(e.target.value))}>
          {Array.from({ length: 12 }, (_, i) => i).map((mo) => (
            <option key={mo} value={mo}>
              {mo + 1}
              {t("月")}
            </option>
          ))}
        </select>
        <button className={todayBtn} onClick={() => m.onJumpTo(m.todayKey)}>
          {t("今日")}
        </button>
      </span>
    </div>
  );
}

function swipeProps(m: CalendarModel) {
  return {
    onTouchStart: (e: React.TouchEvent) => m.onTouchStart(e.touches[0].clientX),
    onTouchEnd: (e: React.TouchEvent) => m.onTouchEnd(e.changedTouches[0].clientX),
  };
}

/* ---------------- dress shells ---------------- */

export function IosCalDress({ m }: { m: CalendarModel }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white p-4 text-[#1c1c1e]" {...swipeProps(m)}>
      <NavHeader m={m} skin="ios" />
      <div className="mt-2">
        <MonthGrid m={m} skin="ios" />
      </div>
      <div className="mt-3 border-t border-black/[0.06] pt-3">
        <DayPanel m={m} skin="ios" />
      </div>
      <div className="mt-4 border-t border-black/[0.06] pt-3">
        <ToolsPanel m={m} skin="ios" />
      </div>
    </div>
  );
}

export function IpadCalDress({ m }: { m: CalendarModel }) {
  return (
    <div className="flex h-full bg-white text-[#1c1c1e]" {...swipeProps(m)}>
      <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-r border-black/[0.07] bg-[#f5f5f7] p-3">
        <div className="text-lg font-bold">
          {m.view.y}
          {t("年")}
          {m.view.m + 1}
          {t("月")}
        </div>
        <ToolsPanel m={m} skin="ipad" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
        <NavHeader m={m} skin="ipad" />
        <div className="mt-2">
          <MonthGrid m={m} skin="ipad" />
        </div>
        <div className="mt-3 border-t border-black/[0.06] pt-3">
          <DayPanel m={m} skin="ipad" />
        </div>
      </div>
    </div>
  );
}

export function MacCalDress({ m }: { m: CalendarModel }) {
  return (
    <div className="flex h-full bg-white text-[#1d1d1f]" {...swipeProps(m)}>
      <aside className="flex w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r border-black/[0.07] bg-[#f5f5f7] p-3">
        <div className="text-base font-bold">
          {m.view.y}
          {t("年")}
          {m.view.m + 1}
          {t("月")}
        </div>
        <ToolsPanel m={m} skin="mac" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
        <NavHeader m={m} skin="mac" />
        <div className="mt-2">
          <MonthGrid m={m} skin="mac" />
        </div>
        <div className="mt-3 border-t border-black/[0.06] pt-3">
          <DayPanel m={m} skin="mac" />
        </div>
      </div>
    </div>
  );
}

export function WinCalDress({ m }: { m: CalendarModel }) {
  return (
    <div className="flex h-full bg-[#f3f3f3] text-[#1b1b1b]" {...swipeProps(m)}>
      <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-r border-black/[0.06] bg-[#f9f9f9] p-3">
        <div className="text-base font-semibold">{monthTitle(m)}</div>
        <DayPanel m={m} skin="win" />
        <ToolsPanel m={m} skin="win" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
        <NavHeader m={m} skin="win" />
        <div className="mt-2 rounded-lg border border-black/[0.05] bg-white p-2 shadow-sm">
          <MonthGrid m={m} skin="win" />
        </div>
      </div>
    </div>
  );
}

export function GnomeCalDress({ m }: { m: CalendarModel }) {
  return (
    <div className="flex h-full flex-col bg-[#fafafa] text-[#2e3436]" {...swipeProps(m)}>
      <div className="flex shrink-0 items-center gap-2 border-b border-black/[0.09] bg-gradient-to-b from-[#f6f5f4] to-[#ebebeb] px-3 py-2">
        <button className="flex h-8 w-8 items-center justify-center rounded-full text-lg hover:bg-black/[0.06]" onClick={() => m.onMove(-1)} aria-label="prev">
          ‹
        </button>
        <span className="text-[15px] font-bold">{monthTitle(m)}</span>
        <button className="flex h-8 w-8 items-center justify-center rounded-full text-lg hover:bg-black/[0.06]" onClick={() => m.onMove(1)} aria-label="next">
          ›
        </button>
        <span className="ml-auto flex items-center gap-1.5">
          <select className="rounded-full bg-black/[0.05] px-2 py-1 text-[13px] outline-none" value={m.view.y} onChange={(e) => m.onSetViewY(parseInt(e.target.value))}>
            {Array.from({ length: 21 }, (_, i) => m.today.getFullYear() - 5 + i).map((y) => (
              <option key={y} value={y}>
                {y}
                {t("年")}
              </option>
            ))}
          </select>
          <button className="rounded-full bg-[#3584e4] px-3.5 py-1 text-[13px] font-medium text-white hover:bg-[#2f76cc]" onClick={() => m.onJumpTo(m.todayKey)}>
            {t("今日")}
          </button>
        </span>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto p-3">
          <MonthGrid m={m} skin="gnome" weekNumbers />
        </div>
        <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l border-black/[0.07] bg-white p-3">
          <DayPanel m={m} skin="gnome" />
          <ToolsPanel m={m} skin="gnome" />
        </aside>
      </div>
    </div>
  );
}

export function GoogleCalDress({ m, wide }: { m: CalendarModel; wide: boolean }) {
  const [toolsOpen, setToolsOpen] = useState(false);
  return (
    <div className="relative flex h-full bg-white text-[#1f1f1f]" {...swipeProps(m)}>
      {wide && (
        <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-r border-black/[0.07] bg-[#f8fafd] p-3">
          <div className="text-base font-medium">{monthTitle(m)}</div>
          <ToolsPanel m={m} skin="google" />
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
        <NavHeader m={m} skin="google" />
        <div className="mt-1">
          <MonthGrid m={m} skin="google" />
        </div>
        <div className="mt-3 border-t border-black/[0.06] pt-3">
          <DayPanel m={m} skin="google" />
        </div>
        {!wide && (
          <div className="mt-4 border-t border-black/[0.06] pt-3">
            <button className="mb-2 flex items-center gap-1 text-sm font-medium text-[#0b57d0]" onClick={() => setToolsOpen((v) => !v)}>
              <LucideGlyph name={toolsOpen ? "x" : "search"} size={16} color="#0b57d0" />
              {t("検索・一覧")}
            </button>
            {toolsOpen && <ToolsPanel m={m} skin="google" />}
          </div>
        )}
      </div>
    </div>
  );
}
