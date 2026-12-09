import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * Makes `entities_e2e` afresh (`database.ts`), so every run starts from
 * the same seed and never touches dev data. Through `tsx`, since it
 * imports the vendored `@poc/db`, whose types neither Node nor Playwright
 * strips under `node_modules`. Playwright starts the servers first, but
 * Entities connects only when a page reads data.
 */
export default function globalSetup() {
  execFileSync(
    "npx",
    ["tsx", fileURLToPath(new URL("./database.ts", import.meta.url))],
    { stdio: "inherit" },
  );
}
