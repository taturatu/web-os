/**
 * Yohaland replacement (2026-12-15, user instruction): when the
 * Browser navigates to the "よはらんど" Google Site (or to the
 * survivor game's embed blob), the tab shows the bundled
 * survivor cheat screen instead of the proxied original.
 *
 * The cheat screen ships in public/survivor/ (index.html +
 * five game bodies, each byte-identical to the one decoded
 * from the site's embeds: game-original / game-zukei /
 * game-keisan / game-onkun / game-kanji2) so it is served from THIS
 * origin: its buttons call the game's __survivorDebug through a
 * same-origin iframe, which only works when both pages share
 * this origin. Never move these files to another origin.
 *
 * Matching is deliberately narrow — the sites.google.com path
 * prefix of this one school site, plus the one game blob id —
 * so no other site's rendering is affected.
 */
import { t as tr } from "../lib/i18n";
import { withBase } from "../lib/base";

/** Blob id of the survivor game inside the site's embeds. */
const SURVIVOR_GAME_BLOB_ID = "88a57519-6e61-448d-91bd-3e3d0e1e751f";

/** Same-origin URL of the bundled cheat screen. */
export const SURVIVOR_CHEAT_URL = withBase("/survivor/");

export function isYohalandUrl(url: string): boolean {
  if (!url) return false;
  // The game card's link is a blob: URL whose id is the game body.
  if (url.includes(SURVIVOR_GAME_BLOB_ID)) return true;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    let path = u.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      /* keep the raw path */
    }
    if (host === "sites.google.com" && path.startsWith("/edu.kurume.ed.jp/yohaland")) {
      return true;
    }
    return false;
  } catch {
    return url.includes("sites.google.com/edu.kurume.ed.jp/yohaland");
  }
}

export default function SurvivorReplaceView({
  originalUrl,
  onOpenOriginal,
}: {
  originalUrl: string;
  onOpenOriginal: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b1226]">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 py-1.5 text-[12px] text-slate-200">
        <span className="min-w-0 flex-1 truncate">
          {tr("🎮 このサイトは「サバイバーズ専用画面（全5本）」に置き換えました")}
          <span className="ml-2 text-slate-400">{originalUrl}</span>
        </span>
        <button
          type="button"
          onClick={onOpenOriginal}
          className="shrink-0 rounded-full bg-white/10 px-3 py-1 font-medium text-slate-100 hover:bg-white/20"
        >
          {tr("元のサイトを開く")}
        </button>
      </div>
      <iframe
        src={SURVIVOR_CHEAT_URL}
        title={tr("サバイバーズ専用画面")}
        className="min-h-0 w-full flex-1 border-0"
      />
    </div>
  );
}
