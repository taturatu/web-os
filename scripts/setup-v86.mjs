// Root entry point: delegates to apps/web-os/scripts/setup-v86.mjs
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const target = path.join(rootDir, "apps/web-os/scripts/setup-v86.mjs");
const res = spawnSync(process.execPath, [target], { stdio: "inherit" });
process.exit(res.status ?? 0);
