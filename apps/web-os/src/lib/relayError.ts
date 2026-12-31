/**
 * Relay data-API error classification (2026-12-31, owner report).
 *
 * The owner panels (ActivityPanel / VisitStatsPanel / DeveloperPanel)
 * read POST /activity/stats, /visit/stats and /feedback/inbox through
 * lib/rx. Until now every failure — HTTP 401/403, 404, a 5xx, a
 * timeout, a missing network or a failed gate issuance — surfaced as
 * the same 「未対応の可能性」 message, which hid the real cause (a
 * relay-side aggregation error, an expired owner token, a forbidden
 * origin, …).
 *
 * This module turns the thrown error into a small code + Japanese
 * headline so each panel can show the actual reason, while still
 * falling back to the on-device summary.
 */

export type RelayErrorCode =
  | "not_owner"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "server"
  | "network"
  | "timeout"
  | "gate"
  | "unknown";

export interface RelayErrorInfo {
  code: RelayErrorCode;
  /** HTTP status when the relay answered. */
  status?: number;
  /** server error tag (e.g. "not_owner") or short error text */
  detail?: string;
}

/** A non-2xx answer from a relay data route (keeps HTTP status + tag). */
export class RelayHttpError extends Error {
  status: number;
  serverCode: string;
  code: RelayErrorCode;
  constructor(status: number, serverCode?: string) {
    super(serverCode || `http_${status}`);
    this.name = "RelayHttpError";
    this.status = status;
    this.serverCode = serverCode || "";
    this.code = relayCodeForStatus(status, serverCode);
  }
}

export function relayCodeForStatus(status: number, serverCode?: string): RelayErrorCode {
  if (serverCode === "not_owner") return "not_owner";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "server";
  return "unknown";
}

/** Build the error a lib/rx data call throws for a non-OK response. */
export function relayHttpError(status: number, json?: unknown): RelayHttpError {
  const tag =
    json && typeof json === "object" && typeof (json as { error?: unknown }).error === "string"
      ? ((json as { error: string }).error)
      : undefined;
  return new RelayHttpError(status, tag);
}

/** Classify whatever a relay read threw (HTTP error, abort, network, gate). */
export function classifyRelayError(err: unknown): RelayErrorInfo {
  if (err instanceof RelayHttpError) {
    return { code: err.code, status: err.status, detail: err.serverCode || undefined };
  }
  const e = err as { name?: unknown; message?: unknown } | null;
  const name = typeof e?.name === "string" ? e.name : "";
  const msg = typeof e?.message === "string" ? e.message : String(err ?? "");
  if (name === "AbortError" || name === "TimeoutError" || /\babort(ed)?\b/i.test(msg)) {
    return { code: "timeout", detail: msg.slice(0, 120) };
  }
  if (/gate (challenge failed|issue failed|not configured|unavailable)|gate challenge|gate issue|^gate unavailable/i.test(msg)) {
    return { code: "gate", detail: msg.slice(0, 120) };
  }
  if (msg === "no_token" || msg === "not_owner") return { code: "not_owner", detail: msg };
  if (/failed to fetch|networkerror|load failed|network|offline/i.test(msg)) {
    return { code: "network", detail: msg.slice(0, 120) };
  }
  return { code: "unknown", detail: msg.slice(0, 120) };
}

/** Short Japanese reason line for a failed owner-panel read. */
export function relayErrorHeadline(info: RelayErrorInfo, kind: "activity" | "visit" | "feedback" = "activity"): string {
  const api =
    kind === "visit"
      ? "訪問集計API"
      : kind === "feedback"
        ? "フィードバック受信箱"
        : "リレー集計API";
  switch (info.code) {
    case "not_owner":
      return "オーナー権限を確認できませんでした（この端末のオーナートークンが無効か期限切れの可能性）。";
    case "unauthorized":
      return "リレーの認証に失敗しました（HTTP 401・ゲートトークン）。再試行してください。";
    case "forbidden":
      return "このオリジンはリレーで許可されていないか、アクセス権がありません（HTTP 403）。";
    case "not_found":
      return `リレーに${api}がありません（HTTP 404・旧リレー版の可能性）。`;
    case "rate_limited":
      return "リレーへのリクエストが多すぎます（HTTP 429）。少し待ってから再試行してください。";
    case "server":
      return `リレー側でエラーが発生しました（HTTP ${info.status ?? 500}）。時間をおいて再試行してください。`;
    case "network":
      return "リレーに接続できませんでした（通信エラー）。";
    case "timeout":
      return "リレーの応答がありませんでした（タイムアウト）。再試行してください。";
    case "gate":
      return "リレーのゲート発行に失敗しました。再試行してください。";
    default:
      return `リレーの${api}を取得できませんでした。`;
  }
}
