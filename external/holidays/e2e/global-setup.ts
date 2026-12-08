import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * Makes `holidays_e2e` afresh and Syncs 2026 into it (`database.ts`), so
 * every run starts from the same Holidays and never touches dev data.
 * Through `tsx`, since it imports the vendored `@poc/db`, whose types
 * neither Node nor Playwright strips under `node_modules`. Playwright starts
 * the servers first, but Holidays connects only when a page reads data.
 */
export default function globalSetup() {
  execFileSync(
    "npx",
    ["tsx", fileURLToPath(new URL("./database.ts", import.meta.url))],
    { stdio: "inherit" },
  );
}
