/**
 * Non-blocking loading indication for proxied frames (2026-12-03,
 * load-feel rework ordered by the owner: "open the site first, let
 * it load behind").
 *
 * The proxy apps used to cover the whole frame area with an opaque
 * "loading…" panel until the proxied page was fully booted, so on a
 * slow device the user stared at a spinner for the entire wait.
 * Now the frame stays visible from the first moment and the page
 * paints progressively as it arrives; the only loading chrome is
 * this thin indeterminate bar pinned to the top of the frame area,
 * plus a compact status chip each app renders for itself.
 */
export default function ProxyProgressBar() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[3px] overflow-hidden bg-sky-500/15"
    >
      <style>
        {
          "@keyframes webos-proxy-progress{0%{left:-40%;width:40%}60%,100%{left:100%;width:40%}}"
        }
      </style>
      <div
        className="absolute top-0 h-full rounded-full bg-sky-500"
        style={{ animation: "webos-proxy-progress 1.4s ease-in-out infinite" }}
      />
    </div>
  );
}
