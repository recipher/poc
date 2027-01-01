import { configDefaults, defineConfig } from "vitest/config";

// Kept separate from vite.config.ts: the React Router plugin isn't meant to
// run under Vitest.
//
// Split into three projects so pure unit tests (`lib`) reuse workers without
// jsdom or Testing Library, `.test.ts` DB/server tests run in `node` without
// jsdom, and only `.test.tsx` component/route tests boot jsdom.
const exclude = [...configDefaults.exclude, "e2e/**"];
const pureUnit = ["app/lib/**/*.test.ts", "infra/**/*.test.ts"];

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    // Room for a test's several 8 s waits (vitest.setup.ts) on a slow run.
    // The platform's copy, which this can't import, is in the poc repo's
    // vitest.timeouts.ts: keep the two the same.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // Test databases don't wait for the disk on each commit: they're thrown
    // away, and only a crash of Postgres could tell. `pg` gives every
    // connection these.
    env: { PGOPTIONS: "-c synchronous_commit=off" },
    // Restored before the file's next test, after Testing Library has unmounted
    // the last one, so no effect still to run calls the real `fetch`.
    unstubGlobals: true,
    // A migrated, seeded copy of Files' database for each test file.
    globalSetup: ["./vitest.global-setup.ts"],
    projects: [
      {
        extends: true,
        test: {
          name: "lib",
          environment: "node",
          isolate: false,
          include: pureUnit,
          exclude,
          setupFiles: ["./vitest.console.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["**/*.test.ts"],
          exclude: [...exclude, ...pureUnit],
          setupFiles: ["./vitest.console.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          environment: "jsdom",
          include: ["**/*.test.tsx"],
          exclude,
          setupFiles: ["./vitest.setup.ts"],
        },
      },
    ],
  },
});
