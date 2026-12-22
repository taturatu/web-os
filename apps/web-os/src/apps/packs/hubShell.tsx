/**
 * Shared shell for the consolidated hub apps (2026-12-16 catalogue
 * slimming). A hub is one catalogue app whose window shows a launcher
 * grid of sections; picking one renders that section's original app
 * component unchanged (its own header, state and saved-data keys), with
 * a slim back bar on top. The last-opened section is remembered per hub
 * via the shared useLocal store, so reopening a hub lands where the
 * user left off — pass `storageKey` unique per hub.
 */
import { useMemo, useState, type ReactNode } from "react";
import { AppHeader, BTN2, IN, ROOT, Tabs, useLocal } from "./shared";
import { NamedIcon } from "../../components/AppIcon";
import { t } from "../../lib/i18n";

export interface HubSection {
  id: string;
  title: string;
  icon: string;
  body: ReactNode;
}

export function HubShell({
  storageKey,
  title,
  sub,
  icon,
  sections,
}: {
  storageKey: string;
  title: string;
  sub: string;
  icon: string;
  sections: HubSection[];
}) {
  const [sel, setSel] = useLocal<string>(storageKey, "");
  const [query, setQuery] = useState("");
  const current = sections.find((s) => s.id === sel) ?? null;
  const shown = useMemo(() => {
    const q = query.trim();
    if (!q) return sections;
    const lower = q.toLowerCase();
    return sections.filter(
      (s) => s.title.includes(q) || s.id.toLowerCase().includes(lower),
    );
  }, [sections, query]);

  if (current) {
    return (
      <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex flex-none items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700/70">
          <button type="button" className={BTN2} onClick={() => setSel("")}>
            ← {t("一覧へ戻る")}
          </button>
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
            <NamedIcon name={current.icon} size={18} />
            <span className="truncate">{current.title}</span>
          </span>
        </div>
        <div className="min-h-0 flex-1">{current.body}</div>
      </div>
    );
  }

  return (
    <div className={ROOT}>
      <AppHeader
        title={title}
        sub={sub}
        icon={<NamedIcon name={icon} size={26} />}
      />
      <input
        className={IN}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("名前で探す")}
        aria-label={t("名前で探す")}
      />
      {shown.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("見つかりませんでした")}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {shown.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSel(s.id)}
              className="flex items-center gap-2.5 rounded-[var(--wos-radius-lg)] bg-white p-3 text-left shadow-[var(--wos-shadow)] ring-1 ring-slate-200 transition hover:bg-slate-50 active:scale-[0.98] dark:bg-slate-800/60 dark:ring-slate-700 dark:hover:bg-slate-800"
            >
              <span aria-hidden>
                <NamedIcon name={s.icon} size={24} />
              </span>
              <span className="min-w-0 truncate text-sm font-medium">
                {s.title}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Two-in-one section body for former duplicate pairs: the two original
 * implementations stay side by side behind a tab switch, so nothing
 * either of them could do is lost in the merge.
 */
export function PairTabs({
  tabs,
}: {
  tabs: { label: string; body: ReactNode }[];
}) {
  const [idx, setIdx] = useState(0);
  return (
    <div className="flex h-full flex-col">
      <div className="flex-none px-3 pt-3">
        <Tabs
          items={tabs.map((tab, i) => ({ value: String(i), label: tab.label }))}
          value={String(idx)}
          onChange={(v) => setIdx(Number(v))}
        />
      </div>
      <div className="min-h-0 flex-1">{tabs[idx]?.body}</div>
    </div>
  );
}
