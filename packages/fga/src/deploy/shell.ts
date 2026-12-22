// Running a hand-run script inside a stage's `sst shell`, which gives it the
// stage's links as `SST_RESOURCE_<name>` variables.

import { spawnSync } from "node:child_process";

/** The `--stage` in `args`, anywhere in them, and the rest in order. */
export function stageArgs(args: string[]): { stage?: string; rest: string[] } {
  let stage: string | undefined;
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--stage") stage = args[++i];
    else if (arg.startsWith("--stage=")) stage = arg.slice("--stage=".length);
    else rest.push(arg);
  }
  return { stage, rest };
}

/**
 * Runs `script` with `args` again, inside `sst shell --stage <stage>`, with
 * `marker` set so the run inside knows it's there. Throws if it fails.
 */
export function rerunInShell(
  stage: string,
  marker: string,
  script: string,
  args: string[],
): void {
  const { status } = spawnSync(
    "npx",
    [
      "sst",
      "shell",
      "--stage",
      stage,
      "--",
      "env",
      `${marker}=1`,
      process.execPath,
      script,
      ...args,
    ],
    { stdio: "inherit" },
  );
  if (status !== 0) throw new Error(`sst shell exited with ${status}`);
}
