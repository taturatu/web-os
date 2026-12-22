// Epoxy engine + native-TLS relay routing (see ./relay-core.mjs).
// Bare-Mux loads this module as the "epoxy" transport; it is the real
// epoxy client with relay routing wrapped around it. The open-retry
// wrapper (./open-retry.mjs) sits inside the relay wrapper: it absorbs
// transient Wisp uplink open failures before they can surface as
// Ultraviolet error pages.
import EpoxyClient from "../epoxy/index.mjs";
import { wrapWithRelay } from "./relay-core.mjs";
import { wrapWithOpenRetry } from "./open-retry.mjs";

export default wrapWithRelay(wrapWithOpenRetry(EpoxyClient));
