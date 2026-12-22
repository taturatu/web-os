// Libcurl engine + native-TLS relay routing (see ./relay-core.mjs).
// Bare-Mux loads this module as the "libcurl" transport; it is the
// existing libcurl adapter (header-shape conversions included) with
// relay routing wrapped around it. The open-retry wrapper
// (./open-retry.mjs) sits inside the relay wrapper: it absorbs
// transient Wisp uplink open failures before they can surface as
// Ultraviolet error pages.
import LibcurlTransportAdapter from "../libcurl/adapter.mjs";
import { wrapWithRelay } from "./relay-core.mjs";
import { wrapWithOpenRetry } from "./open-retry.mjs";

export default wrapWithRelay(wrapWithOpenRetry(LibcurlTransportAdapter));
