/**
 * PROTOTYPE, throwaway: `npm run prototype` runs Time in Isolation on the e2e
 * suite's stubs and seed, with a scratch database (`time_prototype`, made
 * afresh each run: wipe it freely), FGA store and ports of its own. It needs
 * Docker, and no AWS or Auth0.
 */
import { spawn, spawnSync } from "node:child_process";

for (const script of ["e2e/certificate.ts", "e2e/fga.ts", "e2e/database.ts"]) {
  const { status } = spawnSync("npx", ["tsx", script], { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

const { default: config } = await import("../playwright.config.ts");
const { timeUrl } = await import("../e2e/config.ts");
const servers = [config.webServer!].flat().map((server) =>
  spawn(server.command!, {
    shell: true,
    stdio: "inherit",
    env: { ...process.env, ...server.env },
  }),
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    for (const server of servers) server.kill(signal);
    process.exit(0);
  });
console.log(`
PROTOTYPE: ${timeUrl}/policies/set-up/PH?variant=A   (B, C)
Go past the warning for the local certificate, and sign in as Alice Martin.
`);
