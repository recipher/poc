// Fails when a change takes lines out of a committed sst-env.d.ts.
//
// SST regenerates every sst-env.d.ts for the stage it last ran on, so a
// personal stage's copy drops resources other stages have (the root app's run
// strips Holidays' types from external/holidays/sst-env.d.ts) and reformats
// the rest. The committed copies only ever gain links, added by hand
// (docs/development.md). Removing one on purpose: ALLOW_SST_ENV_REMOVALS=1.
//
//   node scripts/check-sst-env.ts            the staged change (pre-commit)
//   node scripts/check-sst-env.ts <base>     the change since <base> (CI)
import { execFileSync } from "node:child_process";

if (process.env.ALLOW_SST_ENV_REMOVALS === "1") process.exit(0);

const base = process.argv[2];
const range = base ? [`${base}...HEAD`] : ["--cached"];
const diff = execFileSync(
  "git",
  ["diff", "-U0", ...range, "--", ":(glob)**/sst-env.d.ts"],
  { encoding: "utf8" },
);

const removedFrom = new Set<string>();
let file = "";
for (const line of diff.split("\n")) {
  const header = /^diff --git a\/(\S+) /.exec(line);
  if (header) file = header[1];
  else if (line.startsWith("-") && !line.startsWith("--- ")) {
    removedFrom.add(file);
  }
}

if (removedFrom.size > 0) {
  console.error(
    [
      "These generated sst-env.d.ts files lose lines, as SST's regeneration for one stage does:",
      ...[...removedFrom].map((name) => `  ${name}`),
      "Restore them with `git checkout <base> -- <file>` and commit only the links you add by hand.",
      "Removing a link on purpose? Set ALLOW_SST_ENV_REMOVALS=1.",
    ].join("\n"),
  );
  process.exit(1);
}
