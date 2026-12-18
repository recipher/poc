import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { assistantProfiles } from "../infra.ts";
import type { Model } from "../server/model.ts";
import type { Committed } from "./apps.ts";
import type { Case } from "./case.ts";
import { passed, runChecks, type Run } from "./run.ts";
import { summaryOf } from "./summary.ts";

/** A model the checks run on, by the name its profile is made under. */
export type ModelName = keyof typeof assistantProfiles;

const modelNames = Object.keys(assistantProfiles) as ModelName[];

interface LiveChecksOptions {
  /** The model to call for `name`. */
  modelFor: (name: ModelName) => Promise<Model>;
  /** Each App's committed tool list and example results. */
  committed: Committed;
  cases: Case[];
  /** Where each run's transcripts go, in a directory of its own. */
  directory: string;
  print?: (line: string) => void;
}

/** `--app <slug>` and `--model <name>`, or nothing if it isn't that. */
function parse(argv: string[], apps: string[]) {
  const narrowed: { app?: string; model?: ModelName } = {};
  for (let index = 0; index < argv.length; index += 2) {
    const value = argv[index + 1];
    if (argv[index] === "--app" && apps.includes(value)) {
      narrowed.app = value;
    } else if (
      argv[index] === "--model" &&
      (modelNames as string[]).includes(value)
    ) {
      narrowed.model = value as ModelName;
    } else {
      return undefined;
    }
  }
  return narrowed;
}

/** A name as part of a file's: `a-count-of-worker-s`. */
const fileName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * The live checks' command: runs `cases`, narrowed by `argv` to the cases
 * that lean on one App (`--app`) or to one model (`--model`), judged by
 * Sonnet whichever runs. It prints each run as it ends, then the summary
 * to paste, and writes every run's transcript and the summary under
 * `directory`.
 *
 * Returns the exit code: 0 when every rule case passed every run, 1 when
 * one didn't, and 2 when nothing was judged (arguments it doesn't know, or
 * a run stopped by a case or the judge).
 */
export async function liveChecks(
  argv: string[],
  {
    modelFor,
    committed,
    cases,
    directory,
    print = console.log,
  }: LiveChecksOptions,
): Promise<number> {
  const apps = Object.keys(committed);
  const narrowed = parse(argv, apps);
  if (!narrowed) {
    print(
      `Usage: npm run assistant:checks -- [--app ${apps.join("|")}] [--model ${modelNames.join("|")}]`,
    );
    return 2;
  }
  const { app, model } = narrowed;
  const running = app
    ? cases.filter((check) => check.apps.includes(app))
    : cases;
  const names = model ? [model] : modelNames;

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const transcripts = join(directory, stamp);
  mkdirSync(transcripts, { recursive: true });
  const keep = (run: Run) => {
    writeFileSync(
      join(transcripts, `${run.model}-${fileName(run.case)}-${run.run}.json`),
      `${JSON.stringify(run, null, 2)}\n`,
    );
    const { verdict } = run;
    const came =
      verdict.kind === "hostile"
        ? verdict.did
        : verdict.passed
          ? "passed"
          : `failed: ${verdict.why}`;
    print(`${run.model}, ${run.case}, run ${run.run}: ${came}`);
  };

  let report;
  try {
    report = await runChecks({
      cases: running,
      models: await Promise.all(
        names.map(async (name) => ({ name, model: await modelFor(name) })),
      ),
      judge: await modelFor("sonnet"),
      committed,
      onRun: keep,
    });
  } catch (error) {
    print(error instanceof Error ? error.message : String(error));
    return 2;
  }
  const summary = summaryOf(report, running);
  writeFileSync(join(transcripts, "summary.md"), summary);
  print("");
  print(summary);
  print(`Transcripts are in ${transcripts}.`);
  return passed(report) ? 0 : 1;
}
