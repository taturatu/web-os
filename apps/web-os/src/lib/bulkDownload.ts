import { useEffect, useState } from "react";
import { installApp, loadInstalledApps } from "./installedApps";
import { markJustInstalled, warmAppCode } from "./installFlow";
import { postNotification } from "./notify";
import { t } from "./i18n";

/**
 * Bulk "download everything" for the App Store (2026-12-15, owner
 * request): one tap installs every catalogue app that is not
 * installed yet, with a live progress readout, cancellation, and an
 * honest end-of-run summary (successes / failures by name, retry
 * just the failures).
 *
 * The per-app work is EXACTLY the single-install route minus the
 * progress theatre: warmAppCode() fetches the app's real code into
 * the Service Worker offline cache (the same function
 * lib/installFlow's startInstall awaits), and installApp() records
 * the install (the same call startInstall finishes with). No new
 * download path is invented — an app only lands in the installed
 * list once its code is provably on the device, and a failure is
 * reported as a failure instead of recording an app that cannot
 * open.
 *
 * Apps are processed one at a time: warmAppCode already fetches a
 * pack's files four-wide internally, and sequential processing keeps
 * storage pressure predictable and the "current app" readout true.
 * State lives at module level like installFlow's, so closing the
 * store window mid-run does not corrupt anything — the run keeps
 * going and the summary is there when the store reopens.
 *
 * Cancellation is cooperative: the in-flight app is allowed to
 * settle (if its code landed it is installed — "work already done
 * stays done"), then the run stops before the next app.
 */

export type BulkFailureReason = "offline" | "fetch";

export interface BulkFailure {
  id: string;
  reason: BulkFailureReason;
}

export interface BulkSnapshot {
  running: boolean;
  /** A run has finished (or was cancelled) and its summary is up. */
  finished: boolean;
  cancelled: boolean;
  /** Apps in the current / last run's queue. */
  total: number;
  /** Processed so far (installed + failed). */
  done: number;
  /** Successfully installed by the run (apps that were installed by
   *  someone else mid-run count too — the end state is installed). */
  succeeded: number;
  failed: BulkFailure[];
  /** The app being warmed right now, or null between apps. */
  currentId: string | null;
  /** Unprocessed apps left over when a run was cancelled. */
  remaining: number;
}

const IDLE: BulkSnapshot = {
  running: false,
  finished: false,
  cancelled: false,
  total: 0,
  done: 0,
  succeeded: 0,
  failed: [],
  currentId: null,
  remaining: 0,
};

let snapshot: BulkSnapshot = IDLE;
let cancelRequested = false;
const listeners = new Set<() => void>();

function emit(next: BulkSnapshot): void {
  snapshot = next;
  for (const fn of listeners) fn();
}

/**
 * Start a bulk run over the given app ids (the store passes every
 * not-yet-installed catalogue app). No-op while a run is active.
 * Returns false when nothing was started (already running, empty
 * queue, or offline — the offline case also posts the same
 * notification single installs use).
 */
export function startBulkDownload(appIds: string[]): boolean {
  if (snapshot.running) return false;
  const queue = [...new Set(appIds)];
  if (queue.length === 0) {
    postNotification(
      "App Store",
      t("すべてインストール済みです"),
      t("カタログのアプリはすべて入手済みです。"),
    );
    return false;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    postNotification(
      "App Store",
      t("オフラインではインストールできません"),
      t("インターネットに接続してから、もう一度お試しください。"),
    );
    return false;
  }
  cancelRequested = false;
  emit({
    running: true,
    finished: false,
    cancelled: false,
    total: queue.length,
    done: 0,
    succeeded: 0,
    failed: [],
    currentId: null,
    remaining: 0,
  });
  void run(queue);
  return true;
}

async function run(queue: string[]): Promise<void> {
  let done = 0;
  let succeeded = 0;
  const failed: BulkFailure[] = [];
  let started = 0;
  for (const id of queue) {
    if (cancelRequested) break;
    started++;
    // Installed meanwhile (a single install, an update flow, …):
    // the goal state is reached, count it and move on.
    if (loadInstalledApps().includes(id)) {
      done++;
      succeeded++;
      emit({ ...snapshot, done, succeeded, failed: [...failed], currentId: null });
      continue;
    }
    emit({ ...snapshot, done, succeeded, failed: [...failed], currentId: id });
    let ok = true;
    try {
      await warmAppCode(id);
    } catch {
      ok = false;
    }
    if (ok) {
      installApp(id);
      markJustInstalled(id);
      succeeded++;
    } else {
      failed.push({
        id,
        reason:
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "fetch",
      });
    }
    done++;
    emit({ ...snapshot, done, succeeded, failed: [...failed], currentId: null });
    // Yield a frame so the progress readout paints between apps.
    await new Promise((r) => setTimeout(r, 0));
  }
  emit({
    running: false,
    finished: true,
    cancelled: cancelRequested,
    total: queue.length,
    done,
    succeeded,
    failed,
    currentId: null,
    // Apps never started (only non-zero after a cancellation).
    remaining: queue.length - started,
  });
}

/** Ask the active run to stop after the current app settles. */
export function cancelBulkDownload(): void {
  if (!snapshot.running) return;
  cancelRequested = true;
}

/** Clear a finished run's summary. */
export function dismissBulkDownload(): void {
  if (snapshot.running) return;
  emit(IDLE);
}

export function getBulkDownloadSnapshot(): BulkSnapshot {
  return snapshot;
}

/** React hook: re-renders whenever the bulk run state changes. */
export function useBulkDownload(): BulkSnapshot {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return snapshot;
}
