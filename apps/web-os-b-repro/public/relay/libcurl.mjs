// Libcurl engine + native-TLS relay routing (see ./relay-core.mjs).
// Bare-Mux loads this module as the "libcurl" transport; it is the
// existing libcurl adapter (header-shape conversions included) with
// relay routing wrapped around it.
import LibcurlTransportAdapter from "../libcurl/adapter.mjs";
import { wrapWithRelay } from "./relay-core.mjs";

export default wrapWithRelay(LibcurlTransportAdapter);
