import { useEffect, useState } from "react";
import { DYNAMIC_APPS } from "../apps/appVersions";
import { APP_PACK } from "../apps/packMap";
import { latestManifest, latestVersionOf } from "./appUpdates";
import { installedVersionOf } from "./installedApps";
import { checkCacheMissing } from "./bgDownload";

/**
 * Offline-ready determination for the App Store badge (2026-12-01).
 *
 * The badge must be HONEST: it is shown only when the app's code is
 * provably stored on this device, using exactly the same definition
 * of "stored" that lib/installFlow's warmAppCode() guarantees when
 * an install completes:
 *
 * - Shell-bundled apps (no lazy pack, not dynamic — see
 *   apps/packMap.ts): the code ships inside the OS shell bundle
 *   itself, which lands atomically with the OS. Nothing separate
 *   needs fetching, so an installed shell app is offline-ready.
 * - Pack apps (apps/packMap.ts APP_PACK): ready only when the pack's
 *   full file closure from the latest known manifest
 *   (`packs[pack] = { file, imports }`) is verified present in the
 *   Service Worker offline cache via bgDownload.checkCacheMissing()
 *   returning an EMPTY missing list. A null result (no controlling
 *   SW / check unavailable) counts as NOT ready — unknown is never
 *   presented as saved. This also covers preinstalled defaults and
 *   apps installed before the real-download install flow existed:
 *   the ledger alone never earns the badge, only the cache check.
 * - Dynamic apps (appVersions.ts DYNAMIC_APPS): same pack check,
 *   but only when the installed version is the latest known one.
 *   The manifest pack record names the LATEST build's chunk; for an
 *   older recorded version (manual-update hold) the chunk that
 *   version would actually load cannot be verified from the latest
 *   manifest, so no badge is shown rather than a guessed one.
 *
 * Apps in the same pack share one cache check (the pack chunk is
 * the unit of storage), so the number of SW round-trips is the
 * number of distinct packs among installed apps, not the app count.
 */
export function useOfflineReady(
  installed: string[],
  manifestBuildId: string | null,
): ReadonlySet<string> {
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const installedKey = installed.join(",");

  useEffect(() => {
    let cancelled = false;
    const ids = installedKey ? installedKey.split(",") : [];
    const base = new Set<string>();
    // pack name -> app ids waiting on that pack's cache check
    const byPack = new Map<string, string[]>();
    for (const id of ids) {
      const dyn = DYNAMIC_APPS[id];
      const pack = dyn?.pack ?? APP_PACK[id];
      if (!pack) {
        base.add(id); // shell-bundled — see module comment
        continue;
      }
      if (dyn && installedVersionOf(id) !== latestVersionOf(id)) {
        continue; // older dynamic version — not verifiable, no badge
      }
      const list = byPack.get(pack) ?? [];
      list.push(id);
      byPack.set(pack, list);
    }
    setReady(base);
    if (byPack.size === 0) return;
    const manifest = latestManifest();
    if (!manifest) return; // pack state unknown until the first poll
    void (async () => {
      const verified = new Set(base);
      await Promise.all(
        [...byPack.entries()].map(async ([pack, appIds]) => {
          const rec = manifest.packs?.[pack];
          if (!rec) return;
          const missing = await checkCacheMissing([rec.file, ...rec.imports]).catch(
            () => null,
          );
          if (missing && missing.length === 0) {
            for (const id of appIds) verified.add(id);
          }
        }),
      );
      if (!cancelled) setReady(verified);
    })();
    return () => {
      cancelled = true;
    };
    // manifestBuildId re-runs the check when a newer build's
    // manifest lands (its pack file names may differ).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installedKey, manifestBuildId]);

  return ready;
}
