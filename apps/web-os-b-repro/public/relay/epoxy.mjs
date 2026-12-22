// Epoxy engine + native-TLS relay routing (see ./relay-core.mjs).
// Bare-Mux loads this module as the "epoxy" transport; it is the real
// epoxy client with relay routing wrapped around it.
import EpoxyClient from "../epoxy/index.mjs";
import { wrapWithRelay } from "./relay-core.mjs";

export default wrapWithRelay(EpoxyClient);
