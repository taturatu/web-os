import { useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";
import { I18nText } from "../components/I18nText";

/**
 * Per-OS clock dresses (2026-12-09). ClockApp owns every piece of
 * state and behaviour (real time, alarms in webos.clock.alarms.v2,
 * stopwatch, endAt-based timer, beeps); these components only
 * present it, each in its shell theme's real Clock app layout:
 *   iphone  -> iOS Clock (black, bottom tab bar)
 *   ios     -> iPad Clock (dark, sidebar)
 *   macos   -> macOS Clock (light toolbar + segmented tabs)
 *   win*    -> Windows Clock (Fluent nav rail + cards)
 *   ubuntu  -> GNOME Clocks (header-bar view switcher)
 *   android / androidtab / chromeos -> Google Clock (Material You)
 * Sections are the real apps' four: 世界時計 / アラーム /
 * ストップウォッチ / タイマー. No section invents data the model
 * does not have (no fake world-city list, no fake sleep mode).
 */

export interface ClockAlarm {
  id: number;
  time: string;
  on: boolean;
  label: string;
}

export interface ClockModel {
  now: Date;
  wareki: string;
  analog: boolean;
  onToggleAnalog: () => void;
  showSec: boolean;
  onSetShowSec: (v: boolean) => void;
  alarms: ClockAlarm[];
  onSetAlarms: (fn: (p: ClockAlarm[]) => ClockAlarm[]) => void;
  newAlarmTime: string;
  onSetNewAlarmTime: (v: string) => void;
  newAlarmLabel: string;
  onSetNewAlarmLabel: (v: string) => void;
  onAddAlarm: () => void;
  firedId: number | null;
  onStopFired: () => void;
  swElapsed: number;
  swRunning: boolean;
  onToggleSw: () => void;
  onLap: () => void;
  onResetSw: () => void;
  onCopyLaps: () => void;
  laps: number[];
  lapDeltas: number[];
  fastest: number | null;
  slowest: number | null;
  avgLap: number | null;
  tH: number;
  tM: number;
  tS: number;
  onSetTH: (v: number) => void;
  onSetTM: (v: number) => void;
  onSetTS: (v: number) => void;
  timerLeftMs: number | null;
  timerTotalMs: number;
  timerRunning: boolean;
  timerDone: boolean;
  onStartTimer: () => void;
  onToggleTimer: () => void;
  onCancelTimer: () => void;
  onPreset: (minutes: number) => void;
  fmt: (ms: number) => string;
}

type Section = "world" | "alarm" | "sw" | "timer";
type Variant = "ios" | "ipad" | "mac" | "win" | "gnome" | "google";

const SECTIONS: { id: Section; label: string; glyph: string }[] = [
  { id: "world", label: "世界時計", glyph: "globe" },
  { id: "alarm", label: "アラーム", glyph: "alarm-clock" },
  { id: "sw", label: "ストップウォッチ", glyph: "timer" },
  { id: "timer", label: "タイマー", glyph: "hourglass" },
];

function dateLine(m: ClockModel): string {
  const d = m.now;
  return `${d.getFullYear()}${t("年")}${d.getMonth() + 1}${t("月")}${d.getDate()}${t("日（")}${t("日月火水木金土")[d.getDay()]}）${m.wareki ? ` ・ ${m.wareki}` : ""}`;
}

function timeText(m: ClockModel): string {
  return m.now.toLocaleTimeString("ja-JP", m.showSec ? {} : { hour: "2-digit", minute: "2-digit" });
}

/* ---------------- shared pieces ---------------- */

function AnalogFace({ m, dark }: { m: ClockModel; dark: boolean }) {
  const now = m.now;
  const secAngle = (now.getSeconds() + now.getMilliseconds() / 1000) * 6;
  const minAngle = (now.getMinutes() + now.getSeconds() / 60) * 6;
  const hourAngle = ((now.getHours() % 12) + now.getMinutes() / 60) * 30;
  const tick = dark ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.45)";
  const ring = dark ? "rgba(255,255,255,0.25)" : "rgba(0,0,0,0.18)";
  const hand = dark ? "#ffffff" : "#111111";
  return (
    <svg viewBox="0 0 100 100" className="h-56 w-56">
      <circle cx="50" cy="50" r="48" fill="none" strokeWidth="2" stroke={ring} />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180;
        return (
          <line key={i} x1={50 + 42 * Math.sin(a)} y1={50 - 42 * Math.cos(a)} x2={50 + 46 * Math.sin(a)} y2={50 - 46 * Math.cos(a)} strokeWidth={i % 3 === 0 ? 2.4 : 1.2} stroke={tick} />
        );
      })}
      <line x1="50" y1="50" x2={50 + 26 * Math.sin((hourAngle * Math.PI) / 180)} y2={50 - 26 * Math.cos((hourAngle * Math.PI) / 180)} strokeWidth="4" strokeLinecap="round" stroke={hand} />
      <line x1="50" y1="50" x2={50 + 38 * Math.sin((minAngle * Math.PI) / 180)} y2={50 - 38 * Math.cos((minAngle * Math.PI) / 180)} strokeWidth="2.6" strokeLinecap="round" stroke={hand} />
      {m.showSec && (
        <line x1="50" y1="56" x2={50 + 42 * Math.sin((secAngle * Math.PI) / 180)} y2={50 - 42 * Math.cos((secAngle * Math.PI) / 180)} strokeWidth="1.2" strokeLinecap="round" stroke="#ff453a" />
      )}
      <circle cx="50" cy="50" r="2.6" fill={hand} />
    </svg>
  );
}

/** Pill switch in the variant's own accent. */
function PillToggle({ on, onClick, accent, track }: { on: boolean; onClick: () => void; accent: string; track: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className="relative h-8 w-[52px] shrink-0 rounded-full transition-colors"
      style={{ backgroundColor: on ? accent : track }}
    >
      <span
        className="absolute top-[2px] h-7 w-7 rounded-full bg-white shadow transition-all"
        style={{ left: on ? "22px" : "2px" }}
      />
    </button>
  );
}

function WorldSection({ m, variant }: { m: ClockModel; variant: Variant }) {
  const dark = variant === "ios" || variant === "ipad" || variant === "google";
  // M-6 (2026-12-31 handson): the digital time is 8 characters wide
  // ("HH:MM:SS") and used to be a fixed text-7xl (72px) — clipped by
  // the content column of the default 520px window (the clock has a
  // left section nav). The section is now a size container: the
  // time starts at text-4xl and grows as the column has room.
  const big =
    variant === "ios" || variant === "ipad"
      ? "text-4xl font-extralight tracking-tight text-white @min-[420px]:text-5xl @min-[520px]:text-6xl @min-[640px]:text-7xl"
      : variant === "google"
        ? "text-4xl font-light tracking-tight text-[#e3e3e3] @min-[420px]:text-5xl @min-[520px]:text-6xl @min-[640px]:text-7xl"
        : variant === "gnome"
          ? "text-4xl font-bold tracking-tight text-[#2e3436] @min-[420px]:text-5xl @min-[520px]:text-6xl @min-[640px]:text-7xl"
          : "text-4xl font-light tracking-tight @min-[420px]:text-5xl @min-[520px]:text-6xl @min-[640px]:text-7xl";
  const sub = dark ? "text-[#98989f]" : "text-slate-500";
  const chipBtn =
    variant === "ios" || variant === "ipad"
      ? "rounded-full bg-[#2c2c2e] px-4 py-1.5 text-sm text-white hover:bg-[#3a3a3c]"
      : variant === "google"
        ? "rounded-full bg-[#2f3033] px-4 py-1.5 text-sm text-[#e3e3e3] hover:bg-[#3a3b3e]"
        : variant === "win"
          ? "rounded-md bg-[#0067c0] px-4 py-1.5 text-sm text-white hover:bg-[#005da6]"
          : "rounded-full bg-black/[0.06] px-4 py-1.5 text-sm hover:bg-black/[0.1]";
  return (
    <div className="@container flex min-w-0 flex-1 flex-col items-center justify-center gap-4 px-4 py-6">
      {m.analog ? (
        <AnalogFace m={m} dark={dark} />
      ) : (
        <div className={`whitespace-nowrap font-mono tabular-nums ${big}`}>{timeText(m)}</div>
      )}
      <div className={`text-base ${sub}`}>{dateLine(m)}</div>
      <div className="flex items-center gap-2">
        <button className={chipBtn} onClick={m.onToggleAnalog}>
          {m.analog ? t("デジタル表示") : t("アナログ表示")}
        </button>
        <label className={`flex items-center gap-2 text-sm ${sub}`}>
          <PillToggle
            on={m.showSec}
            onClick={() => m.onSetShowSec(!m.showSec)}
            accent={variant === "google" ? "#a8c7fa" : variant === "win" ? "#0067c0" : variant === "gnome" ? "#3584e4" : "#34c759"}
            track={dark ? "#48484a" : "#d1d1d6"}
          />
          {t("秒を表示")}
        </label>
      </div>
    </div>
  );
}

function AlarmSection({ m, variant }: { m: ClockModel; variant: Variant }) {
  const [adding, setAdding] = useState(false);
  const dark = variant === "ios" || variant === "ipad" || variant === "google";
  const accent =
    variant === "google" ? "#a8c7fa" : variant === "win" ? "#0067c0" : variant === "gnome" ? "#3584e4" : "#ff9f0a";
  const track = dark ? "#48484a" : "#d1d1d6";
  const rowCls =
    variant === "win"
      ? "rounded-lg border border-black/[0.06] bg-white px-4 py-3 shadow-sm"
      : variant === "google"
        ? "rounded-3xl bg-[#1e1f20] px-4 py-3"
        : variant === "gnome" || variant === "mac"
          ? "border-b border-black/[0.07] px-2 py-3"
          : "border-b border-white/10 px-1 py-3";
  const timeCls =
    variant === "win"
      ? "text-4xl font-light text-[#1b1b1b]"
      : variant === "google"
        ? "text-4xl font-light text-[#e3e3e3]"
        : variant === "gnome"
          ? "text-4xl font-light text-[#2e3436]"
          : variant === "mac"
            ? "text-4xl font-light text-[#1d1d1f]"
            : "text-[42px] font-extralight leading-none text-white";
  const labelCls = dark ? "text-sm text-[#98989f]" : "text-sm text-slate-500";
  const inputCls = dark
    ? "rounded-lg bg-[#2c2c2e] px-2 py-1.5 text-white outline-none"
    : "rounded-md border border-black/10 bg-white px-2 py-1.5 text-slate-800 outline-none";
  const addBtn =
    variant === "win"
      ? "rounded-md bg-[#0067c0] px-4 py-1.5 text-sm text-white hover:bg-[#005da6]"
      : variant === "google"
        ? "rounded-full bg-[#a8c7fa] px-4 py-1.5 text-sm font-medium text-[#0b305f] hover:brightness-110"
        : variant === "gnome"
          ? "rounded-full bg-[#3584e4] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#2f76cc]"
          : "rounded-full bg-[#ff9f0a] px-4 py-1.5 text-sm font-semibold text-black hover:brightness-110";
  const showForm = variant === "ios" || variant === "ipad" ? adding : true;
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto px-4 py-4">
      {(variant === "ios" || variant === "ipad") && (
        <div className="mb-1 flex items-center justify-between">
          <span className="text-lg font-semibold text-white">{t("アラーム")}</span>
          <button
            aria-label={t("追加")}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#ff9f0a] hover:bg-white/10"
            onClick={() => setAdding((v) => !v)}
          >
            <LucideGlyph name="plus" size={22} />
          </button>
        </div>
      )}
      <div className="flex flex-col">
        {m.alarms.map((a) => (
          <div key={a.id} className={`${rowCls} ${m.firedId === a.id ? (dark ? "bg-[#3a2b12]" : "bg-amber-100") : ""}`}>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className={timeCls}>{a.time}</div>
                <div className={`${labelCls} truncate`}>{a.label || t("アラーム")}</div>
              </div>
              {m.firedId === a.id && (
                <>
                  <span className="animate-pulse text-sm font-bold text-amber-400">{<I18nText jp={"時間です！"} />}</span>
                  <button className="rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold text-black" onClick={m.onStopFired}>
                    {t("止める")}
                  </button>
                </>
              )}
              <PillToggle
                on={a.on}
                onClick={() => m.onSetAlarms((p) => p.map((x) => (x.id === a.id ? { ...x, on: !x.on } : x)))}
                accent={variant === "ios" || variant === "ipad" ? "#34c759" : accent}
                track={track}
              />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="time"
                className={`${inputCls} text-sm`}
                value={a.time}
                onChange={(e) => m.onSetAlarms((p) => p.map((x) => (x.id === a.id ? { ...x, time: e.target.value } : x)))}
              />
              <input
                className={`${inputCls} min-w-0 flex-1 text-sm`}
                value={a.label}
                placeholder={t("ラベル")}
                onChange={(e) => m.onSetAlarms((p) => p.map((x) => (x.id === a.id ? { ...x, label: e.target.value } : x)))}
              />
              <button
                aria-label={t("削除")}
                className={dark ? "px-1 text-[#ff453a]" : "px-1 text-rose-500"}
                onClick={() => m.onSetAlarms((p) => p.filter((x) => x.id !== a.id))}
              >
                <LucideGlyph name="trash-2" size={17} />
              </button>
            </div>
          </div>
        ))}
        {m.alarms.length === 0 && <div className={`py-6 text-center text-sm ${labelCls}`}>{t("アラームはありません")}</div>}
      </div>
      {showForm && (
        <div className={`mt-4 flex items-center gap-2 ${variant === "win" ? "rounded-lg border border-black/[0.06] bg-white p-3 shadow-sm" : variant === "google" ? "rounded-3xl bg-[#1e1f20] p-3" : ""}`}>
          <input type="time" className={`${inputCls} text-sm`} value={m.newAlarmTime} onChange={(e) => m.onSetNewAlarmTime(e.target.value)} />
          <input
            className={`${inputCls} min-w-0 flex-1 text-sm`}
            value={m.newAlarmLabel}
            placeholder={t("ラベル")}
            onChange={(e) => m.onSetNewAlarmLabel(e.target.value)}
          />
          <button className={addBtn} onClick={m.onAddAlarm}>
            {t("追加")}
          </button>
        </div>
      )}
      <p className={`mt-3 text-[11px] ${labelCls}`}>{t("アラームはこのアプリを開いている間に鳴ります")}</p>
    </div>
  );
}

function StopwatchSection({ m, variant }: { m: ClockModel; variant: Variant }) {
  const dark = variant === "ios" || variant === "ipad" || variant === "google";
  const timeCls =
    variant === "gnome"
      ? "text-4xl font-bold tabular-nums text-[#2e3436] @min-[420px]:text-5xl @min-[520px]:text-6xl"
      : variant === "win"
        ? "text-4xl font-light tabular-nums text-[#1b1b1b] @min-[420px]:text-5xl @min-[520px]:text-6xl"
        : `text-4xl font-extralight tabular-nums @min-[420px]:text-5xl @min-[520px]:text-6xl ${dark ? "text-white" : "text-slate-800"}`;
  const roundBtn = (bg: string, fg: string, label: string, onClick: () => void, disabled = false) => (
    <button
      className="flex h-[84px] w-[84px] items-center justify-center rounded-full text-[15px] font-medium transition hover:brightness-110 disabled:opacity-40"
      style={{ backgroundColor: bg, color: fg, boxShadow: `inset 0 0 0 3px ${bg}, inset 0 0 0 5px rgba(128,128,128,0.35)` }}
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </button>
  );
  const flatBtn = (primary: boolean) =>
    variant === "google"
      ? primary
        ? "rounded-full bg-[#a8c7fa] px-7 py-2.5 font-medium text-[#0b305f] hover:brightness-110 disabled:opacity-40"
        : "rounded-full bg-[#2f3033] px-6 py-2.5 text-[#e3e3e3] hover:bg-[#3a3b3e] disabled:opacity-40"
      : variant === "win"
        ? primary
          ? "rounded-md bg-[#0067c0] px-6 py-2 font-medium text-white hover:bg-[#005da6] disabled:opacity-40"
          : "rounded-md border border-black/10 bg-white px-6 py-2 hover:bg-black/[0.04] disabled:opacity-40"
        : primary
          ? "rounded-full bg-[#3584e4] px-6 py-2 font-medium text-white hover:bg-[#2f76cc] disabled:opacity-40"
          : "rounded-full bg-black/[0.06] px-6 py-2 hover:bg-black/[0.1] disabled:opacity-40";
  return (
    <div className="@container flex min-w-0 flex-1 flex-col items-center justify-center gap-6 px-4 py-6">
      <div className={`whitespace-nowrap font-mono ${timeCls}`}>{m.fmt(m.swElapsed)}</div>
      {variant === "ios" || variant === "ipad" ? (
        <div className="flex w-full max-w-sm items-center justify-between px-2">
          {roundBtn("#333333", "#ffffff", t("ラップ"), m.onLap, !m.swRunning)}
          {m.swRunning
            ? roundBtn("#3a1d1d", "#ff453a", t("停止"), m.onToggleSw)
            : roundBtn("#1d331f", "#30d158", t("開始"), m.onToggleSw)}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button className={flatBtn(true)} onClick={m.onToggleSw}>
            {m.swRunning ? t("ストップ") : t("スタート")}
          </button>
          <button className={flatBtn(false)} disabled={!m.swRunning} onClick={m.onLap}>
            {t("ラップ")}
          </button>
          <button
            className={flatBtn(false)}
            onClick={m.onResetSw}
          >
            {t("リセット")}
          </button>
          {m.laps.length > 0 && (
            <button className={flatBtn(false)} onClick={m.onCopyLaps}>
              {t("ラップをコピー")}
            </button>
          )}
        </div>
      )}
      {(variant === "ios" || variant === "ipad") && m.laps.length > 0 && (
        <button className="text-sm text-[#98989f] hover:text-white" onClick={m.onResetSw}>
          {t("リセット")}
        </button>
      )}
      {m.laps.length > 0 && m.avgLap !== null && (
        <div className={dark ? "text-sm text-[#98989f]" : "text-sm text-slate-500"}>
          {t("最速ラップ")} {m.fmt(m.fastest!)}／{t("最遅ラップ")} {m.fmt(m.slowest!)}／{t("平均ラップ")} {m.fmt(m.avgLap)}
        </div>
      )}
      {m.laps.length > 0 && (
        <ul className="max-h-44 w-full max-w-sm space-y-0 overflow-y-auto text-[15px]">
          {m.laps.map((lap, i) => {
            const delta = m.lapDeltas[i];
            const isFast = m.fastest !== null && delta === m.fastest;
            const isSlow = m.slowest !== null && delta === m.slowest && m.lapDeltas.length > 1;
            return (
              <li
                key={i}
                className={`flex justify-between border-b px-1 py-2 font-mono tabular-nums ${
                  dark ? "border-white/10" : "border-black/[0.07]"
                } ${isFast ? "text-emerald-400" : isSlow ? "text-rose-400" : dark ? "text-white" : "text-slate-700"}`}
              >
                <span className={dark ? "text-[#98989f]" : "text-slate-400"}>
                  {t("ラップ")} {m.laps.length - i}
                </span>
                <span>+{m.fmt(delta)}</span>
                <span>{m.fmt(lap)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function TimerSection({ m, variant }: { m: ClockModel; variant: Variant }) {
  const dark = variant === "ios" || variant === "ipad" || variant === "google";
  const running = m.timerLeftMs !== null;
  const pct = running && m.timerTotalMs > 0 ? Math.max(0, Math.min(1, (m.timerLeftMs ?? 0) / m.timerTotalMs)) : 0;
  const ringColor = variant === "google" ? "#a8c7fa" : variant === "win" ? "#0067c0" : variant === "gnome" ? "#3584e4" : "#ff9f0a";
  const inputCls = dark
    ? "w-[72px] rounded-xl bg-[#2c2c2e] px-2 py-3 text-center text-2xl text-white outline-none"
    : variant === "win"
      ? "w-[72px] rounded-md border border-black/10 bg-white px-2 py-3 text-center text-2xl text-slate-800 outline-none"
      : "w-[72px] rounded-xl border border-black/10 bg-white px-2 py-3 text-center text-2xl text-slate-800 outline-none";
  const unitCls = dark ? "text-sm text-[#98989f]" : "text-sm text-slate-500";
  const roundBtn = (bg: string, fg: string, label: string, onClick: () => void) => (
    <button
      className="flex h-[84px] w-[84px] items-center justify-center rounded-full text-[15px] font-medium transition hover:brightness-110"
      style={{ backgroundColor: bg, color: fg, boxShadow: `inset 0 0 0 3px ${bg}, inset 0 0 0 5px rgba(128,128,128,0.35)` }}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const flatBtn = (primary: boolean) =>
    variant === "google"
      ? primary
        ? "rounded-full bg-[#a8c7fa] px-7 py-2.5 font-medium text-[#0b305f] hover:brightness-110"
        : "rounded-full bg-[#2f3033] px-6 py-2.5 text-[#e3e3e3] hover:bg-[#3a3b3e]"
      : variant === "win"
        ? primary
          ? "rounded-md bg-[#0067c0] px-6 py-2 font-medium text-white hover:bg-[#005da6]"
          : "rounded-md border border-black/10 bg-white px-6 py-2 hover:bg-black/[0.04]"
        : primary
          ? "rounded-full bg-[#3584e4] px-6 py-2 font-medium text-white hover:bg-[#2f76cc]"
          : "rounded-full bg-black/[0.06] px-6 py-2 hover:bg-black/[0.1]";
  const chipCls = dark
    ? "rounded-full bg-[#2c2c2e] px-3 py-1 text-sm text-white hover:bg-[#3a3a3c]"
    : variant === "win"
      ? "rounded-full border border-black/10 bg-white px-3 py-1 text-sm hover:bg-black/[0.04]"
      : "rounded-full bg-black/[0.06] px-3 py-1 text-sm hover:bg-black/[0.1]";
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-6">
      {running ? (
        <>
          <div className="relative flex items-center justify-center">
            <svg viewBox="0 0 120 120" className="h-64 w-64 -rotate-90">
              <circle cx="60" cy="60" r="54" fill="none" strokeWidth="5" stroke={dark ? "#333336" : "#e5e5e5"} />
              <circle
                cx="60"
                cy="60"
                r="54"
                fill="none"
                strokeWidth="5"
                strokeLinecap="round"
                stroke={ringColor}
                strokeDasharray={2 * Math.PI * 54}
                strokeDashoffset={2 * Math.PI * 54 * (1 - pct)}
              />
            </svg>
            <div className={`absolute font-mono text-5xl tabular-nums ${dark ? "text-white" : "text-slate-800"}`}>
              {m.fmt(m.timerLeftMs ?? 0)}
            </div>
          </div>
          {m.timerDone && <div className="animate-pulse text-xl font-bold text-amber-400">{<I18nText jp={"タイマー終了！"} />}</div>}
          {variant === "ios" || variant === "ipad" ? (
            <div className="flex w-full max-w-sm items-center justify-between px-2">
              {roundBtn("#333333", "#ffffff", t("キャンセル"), m.onCancelTimer)}
              {roundBtn("#3a2b12", "#ff9f0a", m.timerRunning ? t("一時停止") : t("再開"), m.onToggleTimer)}
            </div>
          ) : (
            <div className="flex gap-2">
              <button className={flatBtn(true)} onClick={m.onToggleTimer}>
                {m.timerRunning ? t("一時停止") : t("再開")}
              </button>
              <button className={flatBtn(false)} onClick={m.onCancelTimer}>
                {t("キャンセル")}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex items-end gap-2">
            <div className="flex flex-col items-center gap-1">
              <input type="number" min={0} max={99} className={inputCls} value={m.tH} onChange={(e) => m.onSetTH(Math.max(0, Number(e.target.value) || 0))} />
              <span className={unitCls}>{t("時間")}</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <input type="number" min={0} max={59} className={inputCls} value={m.tM} onChange={(e) => m.onSetTM(Math.max(0, Math.min(59, Number(e.target.value) || 0)))} />
              <span className={unitCls}>{t("分")}</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <input type="number" min={0} max={59} className={inputCls} value={m.tS} onChange={(e) => m.onSetTS(Math.max(0, Math.min(59, Number(e.target.value) || 0)))} />
              <span className={unitCls}>{t("秒")}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {[1, 3, 5, 10, 15, 30, 60].map((min) => (
              <button key={min} className={chipCls} onClick={() => m.onPreset(min)}>
                {min}
                {t("分")}
              </button>
            ))}
          </div>
          {variant === "ios" || variant === "ipad" ? (
            <div className="flex w-full max-w-sm items-center justify-between px-2">
              {roundBtn("#333333", "#8e8e93", t("キャンセル"), m.onCancelTimer)}
              {roundBtn("#1d331f", "#30d158", t("開始"), m.onStartTimer)}
            </div>
          ) : (
            <button className={flatBtn(true)} onClick={m.onStartTimer}>
              {t("スタート")}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function SectionBody({ m, section, variant }: { m: ClockModel; section: Section; variant: Variant }) {
  if (section === "world") return <WorldSection m={m} variant={variant} />;
  if (section === "alarm") return <AlarmSection m={m} variant={variant} />;
  if (section === "sw") return <StopwatchSection m={m} variant={variant} />;
  return <TimerSection m={m} variant={variant} />;
}

/* ---------------- dress shells ---------------- */

export function IosClockDress({ m }: { m: ClockModel }) {
  const [section, setSection] = useState<Section>("world");
  return (
    <div className="flex h-full flex-col bg-black text-white">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <SectionBody m={m} section={section} variant="ios" />
      </div>
      <nav className="flex shrink-0 items-stretch justify-around border-t border-white/10 bg-[#1c1c1e]/95 px-1 pb-1 pt-1.5">
        {SECTIONS.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              className="flex min-w-16 flex-col items-center gap-0.5 rounded-lg px-2 py-1"
              onClick={() => setSection(s.id)}
            >
              <LucideGlyph name={s.glyph} size={24} color={active ? "#ff9f0a" : "#8e8e93"} />
              <span className={`text-[10px] ${active ? "text-[#ff9f0a]" : "text-[#8e8e93]"}`}>{t(s.label)}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export function IpadClockDress({ m }: { m: ClockModel }) {
  const [section, setSection] = useState<Section>("world");
  return (
    <div className="flex h-full bg-black text-white">
      <aside className="flex w-56 shrink-0 flex-col gap-1 border-r border-white/10 bg-[#1c1c1e] p-3">
        <div className="px-2 pb-2 pt-1 text-xl font-bold">{t("時計")}</div>
        {SECTIONS.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] ${active ? "bg-[#3a3a3c] text-white" : "text-[#d1d1d6] hover:bg-white/5"}`}
              onClick={() => setSection(s.id)}
            >
              <LucideGlyph name={s.glyph} size={20} color={active ? "#ff9f0a" : "#8e8e93"} />
              {t(s.label)}
            </button>
          );
        })}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <SectionBody m={m} section={section} variant="ipad" />
      </div>
    </div>
  );
}

export function MacClockDress({ m }: { m: ClockModel }) {
  const [section, setSection] = useState<Section>("world");
  return (
    <div className="flex h-full flex-col bg-[#f5f5f7] text-[#1d1d1f]">
      <div className="flex shrink-0 items-center justify-center border-b border-black/[0.08] bg-gradient-to-b from-[#ececec] to-[#e2e2e2] px-3 py-2">
        <div className="flex rounded-lg bg-black/[0.06] p-0.5">
          {SECTIONS.map((s) => {
            const active = section === s.id;
            return (
              <button
                key={s.id}
                className={`flex items-center gap-1.5 rounded-md px-3.5 py-1 text-[13px] ${active ? "bg-white font-medium shadow-sm" : "text-[#3a3a3c] hover:bg-white/50"}`}
                onClick={() => setSection(s.id)}
              >
                <LucideGlyph name={s.glyph} size={15} color={active ? "#ff9f0a" : "#6e6e73"} />
                {t(s.label)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <SectionBody m={m} section={section} variant="mac" />
      </div>
    </div>
  );
}

export function WinClockDress({ m }: { m: ClockModel }) {
  const [section, setSection] = useState<Section>("world");
  return (
    <div className="flex h-full bg-[#f3f3f3] text-[#1b1b1b]">
      <aside className="flex w-60 shrink-0 flex-col gap-0.5 border-r border-black/[0.06] bg-[#f9f9f9] p-2">
        <div className="px-3 pb-2 pt-2 text-sm font-semibold">{t("時計")}</div>
        {SECTIONS.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              className={`relative flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm ${active ? "bg-black/[0.05] font-medium" : "hover:bg-black/[0.03]"}`}
              onClick={() => setSection(s.id)}
            >
              {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded bg-[#0067c0]" />}
              <LucideGlyph name={s.glyph} size={18} color={active ? "#0067c0" : "#5d5d5d"} />
              {t(s.label)}
            </button>
          );
        })}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <SectionBody m={m} section={section} variant="win" />
      </div>
    </div>
  );
}

export function GnomeClockDress({ m }: { m: ClockModel }) {
  const [section, setSection] = useState<Section>("world");
  return (
    <div className="flex h-full flex-col bg-[#fafafa] text-[#2e3436]">
      <div className="flex shrink-0 items-center justify-between border-b border-black/[0.09] bg-gradient-to-b from-[#f6f5f4] to-[#ebebeb] px-3 py-2">
        <span className="w-16 text-sm font-bold">{t("時計")}</span>
        <div className="flex rounded-full border border-black/[0.09] bg-white/70 p-0.5">
          {SECTIONS.map((s) => {
            const active = section === s.id;
            return (
              <button
                key={s.id}
                className={`rounded-full px-3.5 py-1 text-[13px] ${active ? "bg-[#3584e4] font-medium text-white shadow-sm" : "text-[#2e3436] hover:bg-black/[0.05]"}`}
                onClick={() => setSection(s.id)}
              >
                {t(s.label)}
              </button>
            );
          })}
        </div>
        <span className="w-16" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <SectionBody m={m} section={section} variant="gnome" />
      </div>
    </div>
  );
}

export function GoogleClockDress({ m, wide }: { m: ClockModel; wide: boolean }) {
  const [section, setSection] = useState<Section>("world");
  const navBtn = (s: (typeof SECTIONS)[number]) => {
    const active = section === s.id;
    return (
      <button key={s.id} className="flex flex-col items-center gap-1 px-1 py-1" onClick={() => setSection(s.id)}>
        <span className={`flex h-8 w-14 items-center justify-center rounded-full ${active ? "bg-[#004a77]" : ""}`}>
          <LucideGlyph name={s.glyph} size={21} color={active ? "#c2e7ff" : "#c4c7c5"} />
        </span>
        <span className={`text-[11px] ${active ? "font-medium text-[#e3e3e3]" : "text-[#c4c7c5]"}`}>{t(s.label)}</span>
      </button>
    );
  };
  return (
    <div className="flex h-full bg-[#131314] text-[#e3e3e3]">
      {wide && (
        <aside className="flex w-[76px] shrink-0 flex-col items-center gap-2 border-r border-white/[0.06] bg-[#1e1f20] py-4">
          {SECTIONS.map((s) => {
            const active = section === s.id;
            return (
              <button key={s.id} className="flex w-full flex-col items-center gap-1 py-1" onClick={() => setSection(s.id)}>
                <span className={`flex h-8 w-12 items-center justify-center rounded-full ${active ? "bg-[#004a77]" : ""}`}>
                  <LucideGlyph name={s.glyph} size={20} color={active ? "#c2e7ff" : "#c4c7c5"} />
                </span>
                <span className={`px-0.5 text-center text-[10px] leading-tight ${active ? "font-medium text-[#e3e3e3]" : "text-[#c4c7c5]"}`}>{t(s.label)}</span>
              </button>
            );
          })}
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <SectionBody m={m} section={section} variant="google" />
        </div>
        {!wide && (
          <nav className="flex shrink-0 items-stretch justify-around bg-[#1e1f20] px-2 pb-1.5 pt-1">
            {SECTIONS.map(navBtn)}
          </nav>
        )}
      </div>
    </div>
  );
}
