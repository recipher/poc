import type { CoverageOptions } from "vitest/node";

// Coverage for `npm run test:coverage`, shared by every package's Vitest
// config: each passes the globs for its own source, so files no test imports
// still show, at 0%. Report only: no thresholds.
//
// `exclude` leaves out what a package doesn't measure, beside what every
// package leaves out below.
export function coverage(
  include: string[],
  { exclude = [] }: { exclude?: string[] } = {},
): CoverageOptions {
  return {
    provider: "v8",
    include,
    exclude: [
      ...exclude,
      // Generated output.
      "**/.react-router/**",
      "**/build/**",
      "**/.next/**",
      "**/*.d.ts",
      // Test scaffolding.
      "**/vitest.setup.ts",
      "**/vitest.global-setup.ts",
      "**/test/**",
      "**/testing/**",
      // Run by each test run's global setup, outside the workers coverage
      // measures; schema.test.ts checks what they build.
      "**/db/migrations/**",
    ],
    reporter: ["text", "html", "lcov"],
    reportsDirectory: "./coverage",
  };
}
