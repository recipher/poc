import { readdirSync, readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { coverage } from "./vitest.coverage.ts";

// infra/'s modules with logic of their own (a lifetime, an event pattern,
// the local stand-ins) are each imported by the test beside them; the rest
// declare SST resources, which only run under SST, so coverage leaves them
// out. A test that only reads its module's source, as maintenance.test.ts
// does, doesn't bring it in.
const infra = new URL("./infra/", import.meta.url);
const testedInfra = readdirSync(infra)
  .filter((file) => file.endsWith(".test.ts"))
  .map((file) => file.replace(/\.test\.ts$/, ""))
  .filter((name) =>
    new RegExp(`from "\\./${name}(\\.ts)?"`).test(
      readFileSync(new URL(`${name}.test.ts`, infra), "utf8"),
    ),
  )
  .map((name) => `infra/${name}.ts`);

// One Vitest run for the platform, sharing one pool of workers. Each
// package's vitest.config.ts is a project of its own, keeping its own
// environment, setup files and global setup (so each App builds its own
// template database, which `inject` hands only that project's files), and
// still runs alone from the package's directory. infra/'s and scripts/' tests
// are the root's own project.
//
// All but @poc/db's: its tests drop databases, and Postgres checkpoints on
// every `drop database`, which waits to flush every file the run has
// written. Beside the Apps' test files, each copying a database, that took
// over 20 s, so `npm test` runs @poc/db's on their own first.
export default defineConfig({
  test: {
    projects: [
      "packages/*/vitest.config.ts",
      "!packages/db/vitest.config.ts",
      {
        extends: false,
        test: {
          name: "root",
          include: ["{infra,scripts}/**/*.test.ts"],
          setupFiles: ["./vitest.console.ts"],
          unstubGlobals: true,
        },
      },
    ],
    // Coverage is one option for the whole run under projects, so this is
    // the root project's: `npm run test:coverage` runs it with
    // `--project root`, then each package's own run with its own.
    coverage: coverage([...testedInfra, "scripts/maintenance/**/*.ts"]),
  },
});
