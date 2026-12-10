// `npm run maintenance` (ADR 0048): writes and reports a stage's Maintenance
// switch. It takes its AWS clients injected, so its tests run against fakes.
// Every command can be run again safely: one that finds the switch already
// as it would leave it writes nothing.

import {
  GetParameterCommand,
  ParameterNotFound,
  PutParameterCommand,
  type SSMClient,
} from "@aws-sdk/client-ssm";
import { maintenanceParameter } from "@poc/auth/infra";
import {
  type MaintenanceEntry,
  type MaintenanceSwitch,
  parseMaintenanceSwitch,
} from "@poc/auth/maintenance";
import { parseArgs } from "node:util";

import { writers } from "../../infra/writers.ts";

export const usage = `Usage:
  npm run maintenance -- on <app>|suite --stage <stage> [--until <time>] [--message <text>]
  npm run maintenance -- off <app>|suite --stage <stage>
  npm run maintenance -- status --stage <stage>`;

/** The AWS clients the script works through. */
export type Clients = { ssm: Pick<SSMClient, "send"> };

/** How long an entry may stand before `status` warns: half SQS's 14 days. */
const warnAfterDays = 7;

type Command =
  | {
      kind: "on";
      stage: string;
      target: string;
      until?: string;
      message?: string;
    }
  | { kind: "off"; stage: string; target: string }
  | { kind: "status"; stage: string };

/**
 * Runs the command in `args`, printing the switch it leaves. Throws, having
 * written nothing, when `args` isn't a command, the stage has no switch, or
 * the switch can't be read.
 */
export async function maintenance(
  args: string[],
  {
    ssm,
    now = () => new Date(),
    print = console.log,
  }: Clients & { now?: () => Date; print?: (line: string) => void },
) {
  const command = parse(args);
  const name = maintenanceParameter(command.stage);
  const current = await readSwitch(ssm, command.stage, name);
  const next = after(command, current, now());
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    await ssm.send(
      new PutParameterCommand({
        Name: name,
        Value: JSON.stringify(next),
        Overwrite: true,
      }),
    );
  }
  for (const line of describe(command.stage, next, now())) print(line);
}

function parse(args: string[]): Command {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      stage: { type: "string" },
      until: { type: "string" },
      message: { type: "string" },
    },
  });
  const [kind, target, ...rest] = positionals;
  const fail = (reason: string) => new Error(`${reason}\n\n${usage}`);
  if (rest.length > 0) throw fail("Too many arguments.");
  if (kind !== "on" && kind !== "off" && kind !== "status") {
    throw fail("Say `on`, `off` or `status`.");
  }
  if (kind === "status" ? target !== undefined : !target) {
    throw fail(
      kind === "status"
        ? "`status` takes no App."
        : `Say which App, or \`suite\`, to turn ${kind}.`,
    );
  }
  const { stage, until, message } = values;
  if (!stage) throw fail("Say which stage, with `--stage`.");
  if (kind !== "on" && (until !== undefined || message !== undefined)) {
    throw fail(`Only \`on\` takes ${until ? "`--until`" : "`--message`"}.`);
  }
  if (kind === "status") return { kind, stage };
  if (target !== "suite" && !apps.includes(target)) {
    throw fail(
      `There's no App \`${target}\`: say one of ${apps.join(", ")}, or \`suite\`.`,
    );
  }
  if (kind === "off") return { kind, stage, target };
  if (until !== undefined && Number.isNaN(Date.parse(until))) {
    throw fail(`\`--until\` isn't a time: say one like 2026-12-10T12:00:00Z.`);
  }
  return {
    kind,
    stage,
    target,
    ...(until !== undefined && { until: new Date(until).toISOString() }),
    ...(message && { message }),
  };
}

/** The Apps the switch has entries for: every one with writers but the Shell. */
const apps = Object.keys(writers).filter((slug) => slug !== "shell");

async function readSwitch(
  ssm: Clients["ssm"],
  stage: string,
  name: string,
): Promise<MaintenanceSwitch> {
  try {
    const { Parameter } = await ssm.send(
      new GetParameterCommand({ Name: name }),
    );
    return parseMaintenanceSwitch(Parameter?.Value);
  } catch (error) {
    if (error instanceof ParameterNotFound) {
      throw new Error(
        `no Maintenance switch on stage \`${stage}\`: deploy the platform to \`${stage}\` first`,
        { cause: error },
      );
    }
    throw error;
  }
}

/** The switch `command` leaves, from `current`. */
function after(
  command: Command,
  current: MaintenanceSwitch,
  now: Date,
): MaintenanceSwitch {
  if (command.kind === "status") return current;
  const { target } = command;
  if (command.kind === "off") return withoutEntry(current, target);
  return withEntry(current, target, {
    // Kept on a repeat, so the page, and `status`'s warning, count from when
    // Maintenance really started.
    since: entryOf(current, target)?.since ?? now.toISOString(),
    ...(command.until && { until: command.until }),
    ...(command.message && { message: command.message }),
  });
}

/** The entry `target` (`suite` or an App's slug) has in `current`. */
function entryOf(current: MaintenanceSwitch, target: string) {
  return target === "suite" ? current.suite : current.apps?.[target];
}

/** `current` with `target`'s entry set to `entry`, the others kept. */
function withEntry(
  current: MaintenanceSwitch,
  target: string,
  entry: MaintenanceEntry,
): MaintenanceSwitch {
  if (target === "suite") return { ...current, suite: entry };
  return { ...current, apps: { ...current.apps, [target]: entry } };
}

/** `current` without `target`'s entry, the others kept. */
function withoutEntry(
  { suite, apps }: MaintenanceSwitch,
  target: string,
): MaintenanceSwitch {
  if (target === "suite") return { ...(apps && { apps }) };
  const others = Object.fromEntries(
    Object.entries(apps ?? {}).filter(([slug]) => slug !== target),
  );
  return {
    ...(suite && { suite }),
    ...(Object.keys(others).length > 0 && { apps: others }),
  };
}

/** The switch, line by line, warning of any entry standing too long. */
function describe(stage: string, value: MaintenanceSwitch, now: Date) {
  const entries = [
    ...(value.suite ? [["suite", value.suite] as const] : []),
    ...Object.entries(value.apps ?? {}),
  ];
  if (entries.length === 0)
    return [`On ${stage}: nothing is under Maintenance`];
  return [
    `On ${stage}:`,
    ...entries.map(([target, { since, until, message }]) => {
      const days = (now.getTime() - Date.parse(since)) / 86_400_000;
      return [
        `  ${target}: under Maintenance since ${since}`,
        until ? `, until ${until}` : "",
        days > warnAfterDays
          ? ` (over ${warnAfterDays} days: queued Events are lost after 14)`
          : "",
        message ? `: ${message}` : "",
      ].join("");
    }),
  ];
}
