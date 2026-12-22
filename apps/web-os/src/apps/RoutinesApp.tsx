import { useState } from "react";
import { APPS, appTitle } from "./registry";
import { useModes } from "../lib/modes";
import {
  deleteRoutine,
  newRoutineId,
  requestRunRoutine,
  setRoutineEnabled,
  upsertRoutine,
  useRoutines,
  type Routine,
  type RoutineRepeat,
  type RoutineStep,
} from "../lib/routines";
import { WALLPAPERS } from "../lib/settings";
import { useWindowManager } from "../wm/WindowManager";
import { LucideGlyph } from "../components/AppIcon";
import { t } from "../lib/i18n";

/**
 * Routines app (2026-12-18, A-1): create / edit / run the named
 * step sequences of lib/routines. A routine is a list of steps
 * built from the parts the OS already has (open an app, apply a
 * mode preset, switch desk, change wallpaper, post a
 * notification, wait) plus a schedule — a time of day, daily or
 * weekly — that fires while Web OS is open.
 */

const ICON_CHOICES = [
  "repeat",
  "alarm-clock",
  "bell",
  "book-open",
  "gamepad-2",
  "square-terminal",
  "music",
  "moon",
  "sun",
  "zap",
  "timer",
  "list-checks",
  "folder-open",
  "monitor",
];

const WEEKDAYS = ["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"];

const BTN =
  "min-h-10 rounded-lg bg-black/[0.05] px-3 py-2 text-sm font-medium transition hover:bg-black/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:bg-white/10 dark:hover:bg-white/15";
const BTN_PRIMARY =
  "min-h-10 rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300";
const INPUT =
  "min-h-10 rounded-lg bg-white px-2.5 py-2 text-sm text-slate-800 ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-sky-400 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-600";

function scheduleLabel(r: Routine): string {
  if (!r.time) return t("手動のみ");
  if (r.repeat === "daily") return t("毎日 {time}", { time: r.time });
  if (r.repeat === "weekly") return t("毎週{weekday} {time}", { weekday: t(WEEKDAYS[r.weekday]), time: r.time });
  return t("{time} に1回", { time: r.time });
}

function stepLabel(step: RoutineStep): string {
  switch (step.type) {
    case "openApp": {
      const def = APPS.find((a) => a.id === step.appId);
      return t("アプリを開く：{name}", { name: def ? appTitle(def) : step.appId });
    }
    case "mode":
      return t("モードを適用");
    case "desk":
      return t("デスク{n}へ切り替え", { n: step.deskIndex + 1 });
    case "wallpaper": {
      const w = WALLPAPERS.find((x) => x.id === step.wallpaperId);
      return t("壁紙を変更：{name}", { name: w ? w.name : step.wallpaperId });
    }
    case "notify":
      return t("通知：{title}", { title: step.title || "—" });
    case "wait":
      return t("{n}秒待つ", { n: step.seconds });
  }
}

export default function RoutinesApp() {
  const routines = useRoutines();
  const [editing, setEditing] = useState<Routine | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [ranId, setRanId] = useState<string | null>(null);

  const runNow = (id: string) => {
    if (requestRunRoutine(id, "manual")) {
      setRanId(id);
      window.setTimeout(() => setRanId((cur) => (cur === id ? null : cur)), 2500);
    }
  };

  if (editing) {
    return (
      <RoutineEditor
        initial={editing}
        onClose={() => setEditing(null)}
      />
    );
  }

  const startNew = () => {
    setEditing({
      id: newRoutineId(),
      name: "",
      icon: "repeat",
      enabled: true,
      time: "",
      repeat: "daily",
      weekday: 1,
      steps: [],
      nextAt: null,
      lastFiredAt: null,
      lastRunAt: null,
      createdAt: Date.now(),
    });
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="mb-1 flex items-center gap-2">
        <h1 className="text-base font-bold">{t("ルーチン")}</h1>
        <button type="button" className={`${BTN_PRIMARY} ml-auto`} onClick={startNew}>
          {t("＋ 新しいルーチン")}
        </button>
      </div>
      <p className="mb-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {t("決まった時刻や手動の実行で、アプリを開く・モードを変える・デスクを切り替えるなどの操作を、順番にまとめて実行します。時刻の実行は Web OS を開いている間だけ動きます（閉じていた間の分は、次に開いたときに1回だけ遅れて実行されます）。")}
      </p>

      {routines.length === 0 ? (
        <div className="rounded-xl bg-black/[0.04] px-4 py-6 text-center text-sm text-slate-500 dark:bg-white/5 dark:text-slate-400">
          {t("まだルーチンがありません。「＋ 新しいルーチン」から作れます。")}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {routines.map((r) => (
            <li
              key={r.id}
              className="rounded-xl bg-white p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600/15 text-sky-600 dark:text-sky-300">
                  <LucideGlyph name={r.icon} size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{r.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {scheduleLabel(r)} ・ {t("{n}ステップ", { n: r.steps.length })}
                    {r.lastRunAt
                      ? ` ・ ${t("前回 {date}", { date: new Date(r.lastRunAt).toLocaleString("ja-JP") })}`
                      : ""}
                  </div>
                </div>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-sky-600"
                  checked={r.enabled}
                  onChange={(e) => setRoutineEnabled(r.id, e.target.checked)}
                  aria-label={t("有効")}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className={BTN_PRIMARY}
                  onClick={() => runNow(r.id)}
                  disabled={r.steps.length === 0}
                >
                  {ranId === r.id ? t("実行しました") : t("今すぐ実行")}
                </button>
                <button type="button" className={BTN} onClick={() => setEditing(r)}>
                  {t("編集")}
                </button>
                {confirmDelete === r.id ? (
                  <>
                    <span className="text-xs text-red-600 dark:text-red-400">{t("削除しますか？")}</span>
                    <button
                      type="button"
                      className="min-h-10 rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500"
                      onClick={() => {
                        deleteRoutine(r.id);
                        setConfirmDelete(null);
                      }}
                    >
                      {t("削除する")}
                    </button>
                    <button type="button" className={BTN} onClick={() => setConfirmDelete(null)}>
                      {t("やめる")}
                    </button>
                  </>
                ) : (
                  <button type="button" className={BTN} onClick={() => setConfirmDelete(r.id)}>
                    {t("削除")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RoutineEditor({
  initial,
  onClose,
}: {
  initial: Routine;
  onClose: () => void;
}) {
  const { presets } = useModes();
  const wm = useWindowManager();
  const [name, setName] = useState(initial.name);
  const [icon, setIcon] = useState(initial.icon);
  const [time, setTime] = useState(initial.time);
  const [repeat, setRepeat] = useState<RoutineRepeat>(initial.repeat);
  const [weekday, setWeekday] = useState(initial.weekday);
  const [steps, setSteps] = useState<RoutineStep[]>(initial.steps);
  const [newStepType, setNewStepType] = useState<RoutineStep["type"]>("openApp");

  const deskCount = Math.max(1, wm.desks.length);

  const defaultStep = (type: RoutineStep["type"]): RoutineStep => {
    switch (type) {
      case "openApp":
        return { type, appId: APPS[0]?.id ?? "notepad" };
      case "mode":
        return { type, presetId: presets[0]?.id ?? "" };
      case "desk":
        return { type, deskIndex: 0 };
      case "wallpaper":
        return { type, wallpaperId: WALLPAPERS[0]?.id ?? "" };
      case "notify":
        return { type, title: "", body: "" };
      case "wait":
        return { type, seconds: 5 };
    }
  };

  const patchStep = (idx: number, step: RoutineStep) =>
    setSteps((cur) => cur.map((s, i) => (i === idx ? step : s)));
  const moveStep = (idx: number, dir: -1 | 1) =>
    setSteps((cur) => {
      const next = [...cur];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return cur;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });

  const canSave = name.trim().length > 0 && steps.length > 0;
  const save = () => {
    if (!canSave) return;
    upsertRoutine({
      ...initial,
      name: name.trim(),
      icon,
      time,
      repeat,
      weekday,
      steps,
    });
    onClose();
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="mb-3 flex items-center gap-2">
        <button type="button" className={BTN} onClick={onClose}>
          {t("← 一覧へ")}
        </button>
        <h1 className="text-base font-bold">{t("ルーチンの編集")}</h1>
      </div>

      <label className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("名前")}</label>
      <input
        className={`${INPUT} mb-3`}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t("例：朝の準備")}
        maxLength={60}
      />

      <label className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("アイコン")}</label>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {ICON_CHOICES.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setIcon(g)}
            aria-pressed={icon === g}
            className={`flex h-10 w-10 items-center justify-center rounded-lg ring-1 transition ${
              icon === g
                ? "bg-sky-600 text-white ring-sky-500"
                : "bg-black/[0.04] ring-transparent hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/15"
            }`}
          >
            <LucideGlyph name={g} size={18} />
          </button>
        ))}
      </div>

      <label className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{t("実行する時刻")}</label>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <input
          type="time"
          className={INPUT}
          value={time}
          onChange={(e) => setTime(e.target.value)}
          aria-label={t("実行する時刻")}
        />
        <select
          className={INPUT}
          value={repeat}
          onChange={(e) => setRepeat(e.target.value as RoutineRepeat)}
          aria-label={t("繰り返し")}
        >
          <option value="none">{t("1回だけ")}</option>
          <option value="daily">{t("毎日")}</option>
          <option value="weekly">{t("毎週")}</option>
        </select>
        {repeat === "weekly" && (
          <select
            className={INPUT}
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
            aria-label={t("曜日")}
          >
            {WEEKDAYS.map((w, i) => (
              <option key={w} value={i}>
                {t(w)}
              </option>
            ))}
          </select>
        )}
        {time && (
          <button type="button" className={BTN} onClick={() => setTime("")}>
            {t("時刻を外す（手動のみ）")}
          </button>
        )}
      </div>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
        {t("時刻を空にすると、手動で実行するだけのルーチンになります。")}
      </p>

      <label className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
        {t("ステップ（上から順に実行）")}
      </label>
      <ul className="mb-2 flex flex-col gap-2">
        {steps.map((step, idx) => (
          <li
            key={idx}
            className="rounded-xl bg-white p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10"
          >
            <div className="mb-2 flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400">{idx + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{stepLabel(step)}</span>
              <button type="button" className={BTN} onClick={() => moveStep(idx, -1)} disabled={idx === 0} aria-label={t("上へ")}>
                ↑
              </button>
              <button
                type="button"
                className={BTN}
                onClick={() => moveStep(idx, 1)}
                disabled={idx === steps.length - 1}
                aria-label={t("下へ")}
              >
                ↓
              </button>
              <button
                type="button"
                className={BTN}
                onClick={() => setSteps((cur) => cur.filter((_, i) => i !== idx))}
                aria-label={t("ステップを削除")}
              >
                {t("削除")}
              </button>
            </div>
            <StepParams
              step={step}
              presets={presets}
              deskCount={deskCount}
              onChange={(s) => patchStep(idx, s)}
            />
          </li>
        ))}
      </ul>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          className={INPUT}
          value={newStepType}
          onChange={(e) => setNewStepType(e.target.value as RoutineStep["type"])}
          aria-label={t("ステップの種類")}
        >
          <option value="openApp">{t("アプリを開く")}</option>
          <option value="mode">{t("モードを適用")}</option>
          <option value="desk">{t("デスクを切り替え")}</option>
          <option value="wallpaper">{t("壁紙を変更")}</option>
          <option value="notify">{t("通知する")}</option>
          <option value="wait">{t("待つ")}</option>
        </select>
        <button
          type="button"
          className={BTN}
          onClick={() => setSteps((cur) => [...cur, defaultStep(newStepType)])}
        >
          {t("ステップを追加")}
        </button>
      </div>

      <div className="mt-auto flex items-center gap-2">
        <button type="button" className={BTN_PRIMARY} onClick={save} disabled={!canSave}>
          {t("保存する")}
        </button>
        <button type="button" className={BTN} onClick={onClose}>
          {t("キャンセル")}
        </button>
        {!canSave && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t("名前とステップ（1つ以上）が必要です")}
          </span>
        )}
      </div>
    </div>
  );
}

function StepParams({
  step,
  presets,
  deskCount,
  onChange,
}: {
  step: RoutineStep;
  presets: { id: string; name: string }[];
  deskCount: number;
  onChange: (step: RoutineStep) => void;
}) {
  switch (step.type) {
    case "openApp":
      return (
        <select
          className={`${INPUT} w-full`}
          value={step.appId}
          onChange={(e) => onChange({ type: "openApp", appId: e.target.value })}
          aria-label={t("アプリ")}
        >
          {APPS.map((a) => (
            <option key={a.id} value={a.id}>
              {appTitle(a)}
            </option>
          ))}
        </select>
      );
    case "mode":
      return (
        <select
          className={`${INPUT} w-full`}
          value={step.presetId}
          onChange={(e) => onChange({ type: "mode", presetId: e.target.value })}
          aria-label={t("モード")}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      );
    case "desk":
      return (
        <select
          className={`${INPUT} w-full`}
          value={step.deskIndex}
          onChange={(e) => onChange({ type: "desk", deskIndex: Number(e.target.value) })}
          aria-label={t("デスク")}
        >
          {Array.from({ length: deskCount }, (_, i) => (
            <option key={i} value={i}>
              {t("デスク{n}", { n: i + 1 })}
            </option>
          ))}
        </select>
      );
    case "wallpaper":
      return (
        <select
          className={`${INPUT} w-full`}
          value={step.wallpaperId}
          onChange={(e) => onChange({ type: "wallpaper", wallpaperId: e.target.value })}
          aria-label={t("壁紙")}
        >
          {WALLPAPERS.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      );
    case "notify":
      return (
        <div className="flex flex-col gap-2">
          <input
            className={INPUT}
            value={step.title}
            onChange={(e) => onChange({ type: "notify", title: e.target.value, body: step.body })}
            placeholder={t("通知のタイトル")}
            maxLength={80}
          />
          <input
            className={INPUT}
            value={step.body}
            onChange={(e) => onChange({ type: "notify", title: step.title, body: e.target.value })}
            placeholder={t("通知の本文")}
            maxLength={200}
          />
        </div>
      );
    case "wait":
      return (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="number"
            className={`${INPUT} w-24`}
            min={1}
            max={300}
            value={step.seconds}
            onChange={(e) =>
              onChange({ type: "wait", seconds: Math.min(300, Math.max(0, Number(e.target.value) || 0)) })
            }
            aria-label={t("待つ秒数")}
          />
          {t("秒")}
        </label>
      );
  }
}
