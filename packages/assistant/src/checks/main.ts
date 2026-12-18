// `npm run assistant:checks`: the Assistant's live checks, on the real
// models with the developer's own AWS credentials (the README's "Live
// checks"). It spends real money, so nothing else runs it.
//
// The checks run the Shell's own reply route, which Node can't load as it
// is (its packages import without file extensions), so this loads them
// through Vite, as Vitest does.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runnerImport } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(here, "../..");

const { module } = await runnerImport<typeof import("./live.ts")>(
  join(here, "live.ts"),
  { root: packageRoot, configFile: false, logLevel: "error" },
);

process.exitCode = await module.live(process.argv.slice(2), {
  repositoryRoot: join(packageRoot, "../.."),
  directory: join(packageRoot, ".live-checks"),
});
