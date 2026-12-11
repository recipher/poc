// `npm run maintenance` (ADR 0048): writes and reports a stage's Maintenance
// switch, and pauses and resumes the buffered subscribers of what it shuts,
// by disabling and enabling their event source mappings; and announces and
// withdraws Planned Maintenance (ADR 0054). It takes its AWS
// clients injected, so its tests run against fakes. Every command can be
// run again safely: one that finds the switch, or a mapping, already as it
// would leave it changes nothing there.

import {
  type LambdaClient,
  ListEventSourceMappingsCommand,
  ListTagsCommand,
  UpdateEventSourceMappingCommand,
} from "@aws-sdk/client-lambda";
import {
  GetParameterCommand,
  ParameterNotFound,
  PutParameterCommand,
  type SSMClient,
} from "@aws-sdk/client-ssm";
import { maintenanceParameter, mappingTags } from "@poc/auth/infra";
import {
  type MaintenanceEntry,
  type MaintenanceSwitch,
  parseMaintenanceSwitch,
  type PlannedEntry,
} from "@poc/auth/maintenance";
import type { AppSlug } from "@poc/chrome/apps";
import { parseArgs } from "node:util";

import { titleCase } from "../../infra/names.ts";
import { type Writers, writers } from "../../infra/writers.ts";

export const usage = `Usage:
  npm run maintenance -- announce <app>|suite --stage <stage> --at <time> [--until <time>] [--message <text>]
  npm run maintenance -- unannounce <app>|suite --stage <stage>
  npm run maintenance -- on <app>|suite --stage <stage> [--until <time>] [--message <text>]
  npm run maintenance -- off <app>|suite --stage <stage>
  npm run maintenance -- status --stage <stage>

For planned work: \`announce\` it, then at the time \`on\`, deploy, check
with \`status\`, and \`off\`. An announcement shows a banner and shuts
nothing; \`on\` clears it, taking its --until and --message unless given
anew. \`announce\` again replaces the whole announcement.

--at and --until are times ahead, --until after any --at, as an ISO 8601
date and time with its offset, \`Z\` or ±HH:MM, like 2026-12-10T12:00Z or
2026-12-10T12:00+01:00.

\`on\` again keeps the --until and --message already set unless given anew,
even an --until since past: to clear them, run \`off\`, then \`on\`.`;

/** The AWS clients the script works through. */
export type Clients = {
  ssm: Pick<SSMClient, "send">;
  lambda: Pick<LambdaClient, "send">;
};

/** How long an entry may stand before `status` warns: half SQS's 14 days. */
const warnAfterDays = 7;

/** What a command shuts or opens: an App, by its slug, or the whole suite. */
type Target = AppSlug | "suite";

type Command =
  | {
      kind: "on";
      stage: string;
      target: Target;
      until?: string;
      message?: string;
    }
  | { kind: "off"; stage: string; target: Target }
  | {
      kind: "announce";
      stage: string;
      target: Target;
      at: string;
      until?: string;
      message?: string;
    }
  | { kind: "unannounce"; stage: string; target: Target }
  | { kind: "status"; stage: string };

/** A buffered subscriber, and its event source mapping on the stage, if found. */
interface Subscriber {
  readonly name: string;
  readonly app: AppSlug;
  mapping?: { readonly uuid: string; state: string };
}

/**
 * Runs the command in `args`, printing the switch it leaves and every
 * buffered subscriber's mapping. `on` writes the switch, then pauses the
 * target's subscribers (every App's, for `suite`), so Users stop writing
 * first; `off` resumes them, then clears the switch, so Copies catch up
 * before Users return. Throws, having changed nothing, when `args` isn't a
 * command, the stage has no switch, or the switch can't be read; and,
 * having done the rest, when a subscriber it should pause or resume has no
 * mapping on the stage.
 */
export async function maintenance(
  args: string[],
  {
    ssm,
    lambda,
    now = () => new Date(),
    print = console.log,
  }: Clients & { now?: () => Date; print?: (line: string) => void },
) {
  const command = parse(args, now());
  const name = maintenanceParameter(command.stage);
  const current = await readSwitch(ssm, command.stage, name);
  const next = after(command, current, now());
  // Announcing touches no writer, so it lists none.
  const announcing =
    command.kind === "announce" || command.kind === "unannounce";
  const subscribers = announcing
    ? []
    : await findSubscribers(lambda, command.stage);

  const writeSwitch = async () => {
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    await ssm.send(
      new PutParameterCommand({
        Name: name,
        Value: JSON.stringify(next),
        Overwrite: true,
      }),
    );
  };

  let missing: Subscriber[] = [];
  if (command.kind === "on") {
    await writeSwitch();
    missing = await setMappings(lambda, targeted(subscribers, command.target), {
      enabled: false,
    });
  } else if (announcing) {
    await writeSwitch();
  } else if (command.kind === "off") {
    // Only those nothing else in the switch still holds under Maintenance.
    missing = await setMappings(
      lambda,
      targeted(subscribers, command.target).filter(
        ({ app }) => !underMaintenance(next, app),
      ),
      { enabled: true },
    );
    await writeSwitch();
  }

  const lines = announcing
    ? describeSwitch(command.stage, next, now())
    : describe(command.stage, next, now(), subscribers);
  if (command.kind === "announce" && underMaintenance(next, command.target)) {
    lines.push(
      `${command.target} is under Maintenance now: its banner shows once it's off`,
    );
  }
  for (const line of lines) print(line);
  if (missing.length > 0) {
    throw new Error(
      `no event source mapping on stage \`${command.stage}\` for ${remedies(
        missing,
        command.stage,
      )}`,
    );
  }
}

/**
 * For `missing`, each subscriber's name and how to give it a mapping on
 * `stage`: the platform's are deployed with the platform, an External App's
 * with its own SST app, from its vendored `@poc/*`.
 */
function remedies(missing: Subscriber[], stage: string) {
  const platform = missing.filter(({ app }) => !isExternal(app));
  const external = Object.entries(
    Object.groupBy(
      missing.filter(({ app }) => isExternal(app)),
      ({ app }) => app,
    ),
  );
  return [
    ...(platform.length > 0
      ? [`${names(platform)}: deploy the platform to \`${stage}\` first`]
      : []),
    ...external.map(
      ([app, subscribers]) =>
        `${names(subscribers ?? [])}: ${externalRemedy(app, stage)}`,
    ),
  ].join("; for ");
}

const names = (subscribers: Subscriber[]) =>
  subscribers.map(({ name }) => name).join(", ");

/** How an External App's subscriber gets its mapping on `stage`. */
const externalRemedy = (app: string, stage: string) =>
  `re-vendor ${titleCase(app)} (\`npm run vendor\` in external/${app}) and deploy it to \`${stage}\``;

/** Whether `app` is an External App, deployed from its own SST app. */
function isExternal(app: AppSlug) {
  const row: Writers = writers[app];
  return row.external === true;
}

/** Every App's buffered subscribers, with their mappings on `stage`. */
async function findSubscribers(
  lambda: Clients["lambda"],
  stage: string,
): Promise<Subscriber[]> {
  const subscribers: Subscriber[] = apps.flatMap((app) =>
    writers[app].subscribers
      .filter(({ buffered }) => buffered)
      .map(({ name }) => ({ name, app })),
  );
  // Lambda can't list mappings by tag, so this reads every mapping's tags.
  let marker: string | undefined;
  do {
    const { EventSourceMappings = [], NextMarker } = await lambda.send(
      new ListEventSourceMappingsCommand({ Marker: marker }),
    );
    for (const { UUID, EventSourceMappingArn, State } of EventSourceMappings) {
      if (!UUID || !EventSourceMappingArn) continue;
      const { Tags = {} } = await lambda.send(
        new ListTagsCommand({ Resource: EventSourceMappingArn }),
      );
      if (Tags[mappingTags.stage] !== stage) continue;
      const subscriber = subscribers.find(
        ({ name }) => name === Tags[mappingTags.subscriber],
      );
      if (subscriber) subscriber.mapping = { uuid: UUID, state: State ?? "" };
    }
    marker = NextMarker;
  } while (marker);
  return subscribers;
}

/** The subscribers of `target`: an App's slug, or `suite` for every App's. */
function targeted(subscribers: Subscriber[], target: Target) {
  return subscribers.filter(({ app }) => target === "suite" || app === target);
}

/** Whether `app` is under Maintenance, by its own entry or the suite's. */
function underMaintenance(value: MaintenanceSwitch, app: string) {
  return !!value.suite || !!value.apps?.[app];
}

/** Whether a mapping in `state` is paused, or on its way to it. */
const paused = (state: string) => state === "Disabled" || state === "Disabling";

/**
 * Enables or disables each of `subscribers`' mappings, leaving any already
 * so, and returns those without a mapping.
 */
async function setMappings(
  lambda: Clients["lambda"],
  subscribers: Subscriber[],
  { enabled }: { enabled: boolean },
) {
  const missing: Subscriber[] = [];
  for (const subscriber of subscribers) {
    const { mapping } = subscriber;
    if (!mapping) {
      missing.push(subscriber);
      continue;
    }
    if (paused(mapping.state) !== enabled) continue;
    const { State } = await lambda.send(
      new UpdateEventSourceMappingCommand({
        UUID: mapping.uuid,
        Enabled: enabled,
      }),
    );
    mapping.state = State ?? (enabled ? "Enabling" : "Disabling");
  }
  return missing;
}

const kinds = ["on", "off", "announce", "unannounce", "status"] as const;

function parse(args: string[], now: Date): Command {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      stage: { type: "string" },
      at: { type: "string" },
      until: { type: "string" },
      message: { type: "string" },
    },
  });
  const [given, target, ...rest] = positionals;
  const fail = (reason: string) => new Error(`${reason}\n\n${usage}`);
  if (rest.length > 0) throw fail("Too many arguments.");
  const kind = kinds.find((known) => known === given);
  if (!kind) {
    throw fail("Say `on`, `off`, `announce`, `unannounce` or `status`.");
  }
  if (kind === "status" ? target !== undefined : !target) {
    throw fail(
      kind === "status"
        ? "`status` takes no App."
        : `Say which App, or \`suite\`, to ${kind === "on" || kind === "off" ? `turn ${kind}` : kind}.`,
    );
  }
  const { stage, at, until, message } = values;
  if (!stage) throw fail("Say which stage, with `--stage`.");
  if (kind !== "announce" && at !== undefined) {
    throw fail("Only `announce` takes `--at`.");
  }
  if (
    kind !== "on" &&
    kind !== "announce" &&
    (until !== undefined || message !== undefined)
  ) {
    throw fail(
      `Only \`on\` and \`announce\` take ${until === undefined ? "`--message`" : "`--until`"}.`,
    );
  }
  if (kind === "status") return { kind, stage };
  if (!isTarget(target)) {
    throw fail(
      `There's no App \`${target}\`: say one of ${apps.join(", ")}, or \`suite\`.`,
    );
  }
  if (kind === "off" || kind === "unannounce") return { kind, stage, target };

  /** `text`, the value of `--${flag}`, as a time after `after`. */
  const time = (flag: string, text: string, after: Date, ahead: string) => {
    const parsed = parseTime(text);
    if (parsed === null) {
      throw fail(
        `\`--${flag}\` needs a date, a time and an offset, like 2026-12-10T12:00Z or 2026-12-10T12:00+01:00.`,
      );
    }
    if (parsed.getTime() <= after.getTime()) {
      throw fail(`\`--${flag}\` is ${parsed.toISOString()}, ${ahead}.`);
    }
    return parsed;
  };
  if (kind === "on") {
    const back =
      until === undefined
        ? undefined
        : time("until", until, now, "already past: say a time ahead");
    return {
      kind,
      stage,
      target,
      ...(back && { until: back.toISOString() }),
      ...(message && { message }),
    };
  }
  if (at === undefined) throw fail("Say when it starts, with `--at`.");
  const start = time("at", at, now, "already past: say a time ahead");
  const back =
    until === undefined
      ? undefined
      : time(
          "until",
          until,
          start,
          `not after \`--at\` (${start.toISOString()}): say a later time`,
        );
  return {
    kind,
    stage,
    target,
    at: start.toISOString(),
    ...(back && { until: back.toISOString() }),
    ...(message && { message }),
  };
}

/**
 * `text` as a time, if it's an ISO 8601 date and time with an explicit
 * offset, `Z` or `±HH:MM`, seconds and their fractions optional; otherwise
 * null. A date alone, or a time with no offset, would be read in whatever
 * zone the script happens to run in.
 */
function parseTime(text: string): Date | null {
  const groups = timeFormat.exec(text)?.groups;
  if (!groups) return null;
  const { date = "", hour, minute, second = "00" } = groups;
  const { offsetHour = "00", offsetMinute = "00" } = groups;
  // Date.parse rolls 30 February over into 2 March, and 24:00 into tomorrow.
  const day = new Date(`${date}T00:00Z`);
  const real =
    !Number.isNaN(day.getTime()) &&
    day.toISOString().startsWith(date) &&
    Number(hour) < 24 &&
    Number(minute) < 60 &&
    Number(second) < 60 &&
    Number(offsetHour) < 24 &&
    Number(offsetMinute) < 60;
  return real ? new Date(text) : null;
}

const timeFormat =
  /^(?<date>\d{4}-\d{2}-\d{2})T(?<hour>\d{2}):(?<minute>\d{2})(?::(?<second>\d{2})(?:\.\d+)?)?(?:Z|[+-](?<offsetHour>\d{2}):(?<offsetMinute>\d{2}))$/;

/** The Apps the switch has entries for: every one with writers but the Shell. */
const apps = Object.keys(writers).filter(
  (slug): slug is AppSlug => slug !== "shell",
);

function isTarget(target: string | undefined): target is Target {
  return target === "suite" || apps.some((app) => app === target);
}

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
  if (command.kind === "unannounce") return withoutPlanned(current, target);
  if (command.kind === "announce") {
    const { at, until, message } = command;
    return withPlanned(current, target, {
      at,
      ...(until && { until }),
      ...(message && { message }),
    });
  }
  // Kept on a repeat, so an interrupted run repeated without its flags
  // changes nothing: when Maintenance really started, from which the page
  // and `status`'s warning count, and the until and message, unless given
  // again. Clearing them is `off`, then `on`. Starting, it clears the
  // target's announcement in the same write, carrying its until and message
  // unless given anew, so the banner and the maintenance page never show
  // together (ADR 0054); a repeat keeps it, as it's then for the next window.
  const entry = entryOf(current, target);
  const { until, message } = entry ?? plannedOf(current, target) ?? {};
  return withEntry(entry ? current : withoutPlanned(current, target), target, {
    since: entry?.since ?? now.toISOString(),
    ...((command.until ?? until) && { until: command.until ?? until }),
    ...((command.message ?? message) && {
      message: command.message ?? message,
    }),
  });
}

/** The announcement `target` (`suite` or an App's slug) has in `current`. */
function plannedOf(current: MaintenanceSwitch, target: Target) {
  return target === "suite"
    ? current.planned?.suite
    : current.planned?.apps?.[target];
}

/** The entry `target` (`suite` or an App's slug) has in `current`. */
function entryOf(current: MaintenanceSwitch, target: Target) {
  return target === "suite" ? current.suite : current.apps?.[target];
}

/** `current` with `target`'s entry set to `entry`, the others kept. */
function withEntry(
  current: MaintenanceSwitch,
  target: Target,
  entry: MaintenanceEntry,
): MaintenanceSwitch {
  if (target === "suite") return { ...current, suite: entry };
  return { ...current, apps: { ...current.apps, [target]: entry } };
}

/** `current` with `target`'s announcement set to `entry`, the rest kept. */
function withPlanned(
  current: MaintenanceSwitch,
  target: Target,
  entry: PlannedEntry,
): MaintenanceSwitch {
  const planned = current.planned ?? {};
  return {
    ...current,
    planned:
      target === "suite"
        ? { ...planned, suite: entry }
        : { ...planned, apps: { ...planned.apps, [target]: entry } },
  };
}

/** `current` without `target`'s announcement, the rest kept. */
function withoutPlanned(
  { planned, ...rest }: MaintenanceSwitch,
  target: Target,
): MaintenanceSwitch {
  const suite = target === "suite" ? undefined : planned?.suite;
  const others = Object.entries(planned?.apps ?? {}).filter(
    ([slug]) => slug !== target,
  );
  const left = {
    ...(suite && { suite }),
    ...(others.length > 0 && { apps: Object.fromEntries(others) }),
  };
  return { ...rest, ...(Object.keys(left).length > 0 && { planned: left }) };
}

/** `current` without `target`'s entry, the others, and what's planned, kept. */
function withoutEntry(
  { suite, apps, ...rest }: MaintenanceSwitch,
  target: Target,
): MaintenanceSwitch {
  if (target === "suite") return { ...(apps && { apps }), ...rest };
  const others = Object.fromEntries(
    Object.entries(apps ?? {}).filter(([slug]) => slug !== target),
  );
  return {
    ...(suite && { suite }),
    ...(Object.keys(others).length > 0 && { apps: others }),
    ...rest,
  };
}

/**
 * The switch, line by line, warning of any entry standing too long, then
 * each subscriber's mapping, flagging any that disagrees with the switch.
 */
function describe(
  stage: string,
  value: MaintenanceSwitch,
  now: Date,
  subscribers: Subscriber[],
) {
  return [
    ...describeSwitch(stage, value, now),
    "Buffered subscribers:",
    ...subscribers.map(({ name, app, mapping }) => {
      const line = `  ${name}: `;
      if (!mapping) {
        return `${line}no event source mapping (${isExternal(app) ? externalRemedy(app, stage) : "deploy the platform"})`;
      }
      const state = mapping.state.toLowerCase();
      const shut = underMaintenance(value, app);
      if (paused(mapping.state) === shut) return line + state;
      return `${line}${state}, but ${app} ${shut ? "is" : "isn't"} under Maintenance: run \`npm run maintenance -- ${shut ? "on" : "off"} ${value.suite ? "suite" : app} --stage ${stage}\` again`;
    }),
  ];
}

function describeSwitch(stage: string, value: MaintenanceSwitch, now: Date) {
  return [
    ...describeEntries(stage, value, now),
    ...describePlanned(stage, value, now),
  ];
}

/**
 * Each announcement, if any, warning of one whose start has passed while
 * its target isn't under Maintenance, and noting one whose target is.
 */
function describePlanned(stage: string, value: MaintenanceSwitch, now: Date) {
  const { suite, apps = {} } = value.planned ?? {};
  const announcements = [
    ...(suite ? [["suite", suite] as const] : []),
    ...Object.entries(apps),
  ];
  if (announcements.length === 0) return [];
  return [
    "Planned Maintenance:",
    ...announcements.map(([target, { at, until, message }]) => {
      const shut = underMaintenance(value, target);
      const overdue = !shut && Date.parse(at) <= now.getTime();
      return [
        `  ${target}: from ${at}`,
        until ? `, until ${until}` : "",
        shut ? " (under Maintenance now)" : "",
        overdue
          ? ` (overdue: run \`npm run maintenance -- on ${target} --stage ${stage}\`, or \`unannounce\` it)`
          : "",
        message ? `: ${message}` : "",
      ].join("");
    }),
  ];
}

function describeEntries(stage: string, value: MaintenanceSwitch, now: Date) {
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
