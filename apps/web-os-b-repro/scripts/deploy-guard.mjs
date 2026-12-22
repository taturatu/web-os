/**
 * Deploy guard for web-os-b-repro (security fix, 2026-12-18).
 *
 * The repro build previously deployed straight to the production
 * Cloudflare Pages project ("web-os") — one accidental `npm run
 * deploy` in this tree would have overwritten the live site with the
 * repro subset. Deploying is therefore disabled by default: set
 * REPRO_PAGES_PROJECT to a DEDICATED Pages project for the repro
 * build (never "web-os") to enable it.
 */
import { execSync } from "node:child_process";

const project = process.env.REPRO_PAGES_PROJECT;

if (!project) {
  console.error(
    "repro deploy is disabled: set REPRO_PAGES_PROJECT to a dedicated " +
      "Cloudflare Pages project for the repro build first (never \"web-os\").",
  );
  process.exit(1);
}
if (project === "web-os") {
  console.error(
    "refusing to deploy: \"web-os\" is the production Pages project. " +
      "Point REPRO_PAGES_PROJECT at a dedicated repro project.",
  );
  process.exit(1);
}
if (!/^[a-z0-9][a-z0-9-]*$/i.test(project)) {
  console.error(`refusing to deploy: invalid project name ${JSON.stringify(project)}`);
  process.exit(1);
}

execSync("npm run build", { stdio: "inherit" });
execSync(`npx wrangler pages deploy dist --project-name ${project}`, {
  stdio: "inherit",
});
