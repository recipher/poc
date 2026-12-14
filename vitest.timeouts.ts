// How long the platform's tests wait, shared by every package's Vitest config
// (`testTimeout`) and jsdom setup (`configure({ asyncUtilTimeout })`). CI runs
// the test files side by side on few cores, so a page's loaders, actions and
// effects take several times longer there than locally: Testing Library's
// default 1 s for a `findBy…` or `waitFor` fails a different handful of tests
// each run. External Apps can't import this, so each keeps a copy in its own
// vitest.config.ts and vitest.setup.ts.

/** in milliseconds: how long a `findBy…` or `waitFor` waits. */
export const asyncUtilTimeout = 4000;

/** in milliseconds: room for a test's several waits on a slow run. */
export const testTimeout = 10_000;
