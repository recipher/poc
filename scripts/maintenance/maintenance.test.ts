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
import { describe, expect, it } from "vitest";

import { maintenance } from "./maintenance.ts";

const parameter = "/poc/qa/platform/maintenance";
const now = new Date("2026-12-10T10:00:00Z");

/**
 * An SSM client over one stage's parameters, `qa`'s switch holding `value`
 * (none at all when it's undefined), recording each value written, and
 * that it wrote it in `log`.
 */
function fakeSsm(value: unknown, log: string[] = []) {
  const parameters = new Map<string, string>();
  if (value !== undefined) parameters.set(parameter, JSON.stringify(value));
  const writes: string[] = [];
  const ssm = {
    async send(command: GetParameterCommand | PutParameterCommand) {
      const name = command.input.Name ?? "";
      if (command instanceof PutParameterCommand) {
        if (!command.input.Overwrite) throw new Error("not overwriting");
        writes.push(command.input.Value ?? "");
        log.push("write switch");
        parameters.set(name, command.input.Value ?? "");
        return {};
      }
      const stored = parameters.get(name);
      if (stored === undefined) {
        throw new ParameterNotFound({ message: name, $metadata: {} });
      }
      return { Parameter: { Name: name, Value: stored } };
    },
  } as unknown as Pick<SSMClient, "send">;
  return {
    ssm,
    writes,
    switch: () => JSON.parse(parameters.get(parameter) ?? "null") as unknown,
  };
}

/** The buffered subscribers, each with an event source mapping on a stage. */
const buffered = [
  "WorkerSubscriber",
  "AccountSubscriber",
  "HomeSubscriber",
  "SettingsSubscriber",
  "InboxSubscriber",
  "AccessSubscriber",
  "EntitiesSubscriber",
  "TimeSubscriber",
  "TrackSubscriber",
  "FilesSubscriber",
  "FilesScanResultsSubscriber",
];

type MappingState = "Enabled" | "Disabled" | "Enabling" | "Disabling";

/**
 * A Lambda client over an account's event source mappings: `qa`'s, one per
 * buffered subscriber, each `Enabled` unless `states` says otherwise (and
 * missing when it says `null`), and `production`'s, all `Enabled`. It lists
 * them two at a time, and records each change in `log`.
 */
function fakeLambda(
  states: Record<string, MappingState | null> = {},
  log: string[] = [],
) {
  const mappings = [
    ...buffered.flatMap((subscriber) => {
      const state =
        states[subscriber] === undefined ? "Enabled" : states[subscriber];
      return state === null ? [] : [{ stage: "qa", subscriber, state }];
    }),
    ...buffered.map((subscriber) => ({
      stage: "production",
      subscriber,
      state: "Enabled" as MappingState,
    })),
  ].map((mapping, i) => ({ ...mapping, uuid: `uuid-${i}` }));
  const arn = (uuid: string) =>
    `arn:aws:lambda:eu-west-2:123456789012:event-source-mapping:${uuid}`;
  const lambda = {
    async send(
      command:
        | ListEventSourceMappingsCommand
        | ListTagsCommand
        | UpdateEventSourceMappingCommand,
    ) {
      if (command instanceof ListEventSourceMappingsCommand) {
        const start = Number(command.input.Marker ?? 0);
        const page = mappings.slice(start, start + 2);
        return {
          EventSourceMappings: page.map(({ uuid, state }) => ({
            UUID: uuid,
            EventSourceMappingArn: arn(uuid),
            State: state,
          })),
          ...(start + 2 < mappings.length && { NextMarker: `${start + 2}` }),
        };
      }
      if (command instanceof ListTagsCommand) {
        const mapping = mappings.find(
          ({ uuid }) => arn(uuid) === command.input.Resource,
        );
        if (!mapping) throw new Error(`no ${command.input.Resource}`);
        return {
          Tags: {
            "platform:environment": mapping.stage,
            "poc:stage": mapping.stage,
            "poc:subscriber": mapping.subscriber,
          },
        };
      }
      const mapping = mappings.find(({ uuid }) => uuid === command.input.UUID);
      if (!mapping) throw new Error(`no ${command.input.UUID}`);
      if (mapping.stage !== "qa") throw new Error("not qa");
      const { Enabled } = command.input;
      log.push(`${Enabled ? "enable" : "disable"} ${mapping.subscriber}`);
      mapping.state = Enabled ? "Enabling" : "Disabling";
      return { UUID: mapping.uuid, State: mapping.state };
    },
  } as unknown as Pick<LambdaClient, "send">;
  return {
    lambda,
    /** Each of `qa`'s mappings' state, by subscriber. */
    states: () =>
      Object.fromEntries(
        mappings
          .filter(({ stage }) => stage === "qa")
          .map(({ subscriber, state }) => [subscriber, state]),
      ),
  };
}

/**
 * Runs `npm run maintenance -- <command>` against `store`'s switch and
 * `aws`'s mappings (every one of them `Enabled`, by default), returning what
 * it printed.
 */
async function run(
  store: ReturnType<typeof fakeSsm>,
  command: string,
  aws: ReturnType<typeof fakeLambda> = fakeLambda(),
) {
  const lines: string[] = [];
  await maintenance(command.split(" "), {
    ssm: store.ssm,
    lambda: aws.lambda,
    now: () => now,
    print: (line) => lines.push(line),
  });
  return lines.join("\n");
}

/** What `run` printed of the switch, without the subscribers. */
async function printedSwitch(
  store: ReturnType<typeof fakeSsm>,
  command: string,
) {
  const printed = await run(store, command);
  return printed.slice(0, printed.indexOf("\nBuffered subscribers:"));
}

describe("on and off with the writers", () => {
  const since = "2026-12-09T08:00:00.000Z";

  it("`on` writes the switch, then pauses the App's subscribers", async () => {
    const log: string[] = [];
    const store = fakeSsm({}, log);
    const aws = fakeLambda({}, log);

    await run(store, "on worker --stage qa", aws);

    expect(log).toEqual(["write switch", "disable WorkerSubscriber"]);
    expect(aws.states()).toMatchObject({
      WorkerSubscriber: "Disabling",
      AccountSubscriber: "Enabled",
    });
  });

  it("`off` resumes the App's subscribers, then clears the switch", async () => {
    const log: string[] = [];
    const store = fakeSsm({ apps: { worker: { since } } }, log);
    const aws = fakeLambda({ WorkerSubscriber: "Disabled" }, log);

    await run(store, "off worker --stage qa", aws);

    expect(log).toEqual(["enable WorkerSubscriber", "write switch"]);
    expect(store.switch()).toEqual({});
  });

  it("`on suite` writes the switch, then pauses every App's subscribers", async () => {
    const log: string[] = [];
    const aws = fakeLambda({}, log);

    await run(fakeSsm({}, log), "on suite --stage qa", aws);

    expect(log).toEqual([
      "write switch",
      ...buffered.map((name) => `disable ${name}`),
    ]);
    expect(Object.values(aws.states())).toEqual(
      buffered.map(() => "Disabling"),
    );
  });

  it("`off suite` resumes every App's subscribers, then clears the switch", async () => {
    const log: string[] = [];
    const store = fakeSsm({ suite: { since } }, log);
    const paused = Object.fromEntries(
      buffered.map((name) => [name, "Disabled" as const]),
    );

    await run(store, "off suite --stage qa", fakeLambda(paused, log));

    expect(log).toEqual([
      ...buffered.map((name) => `enable ${name}`),
      "write switch",
    ]);
    expect(store.switch()).toEqual({});
  });

  it("`off suite` leaves paused an App still under Maintenance itself", async () => {
    const log: string[] = [];
    const paused = Object.fromEntries(
      buffered.map((name) => [name, "Disabled" as const]),
    );
    const store = fakeSsm({ suite: { since }, apps: { worker: { since } } });

    await run(store, "off suite --stage qa", fakeLambda(paused, log));

    expect(log).not.toContain("enable WorkerSubscriber");
    expect(log).toContain("enable AccountSubscriber");
  });

  it("`off` leaves an App's subscribers paused while the suite is under Maintenance", async () => {
    const log: string[] = [];
    const store = fakeSsm({ suite: { since }, apps: { worker: { since } } });
    const aws = fakeLambda({ WorkerSubscriber: "Disabled" }, log);

    await run(store, "off worker --stage qa", aws);

    expect(log).toEqual([]);
    expect(store.switch()).toEqual({ suite: { since } });
  });

  it("`on` run again after it stopped before pausing finishes the job", async () => {
    const log: string[] = [];
    const store = fakeSsm({ apps: { worker: { since } } }, log);

    await run(store, "on worker --stage qa", fakeLambda({}, log));

    expect(log).toEqual(["disable WorkerSubscriber"]);
  });

  it("`on suite` run again after it stopped halfway pauses only the rest", async () => {
    const log: string[] = [];
    const store = fakeSsm({ suite: { since } }, log);
    const aws = fakeLambda(
      { WorkerSubscriber: "Disabled", AccountSubscriber: "Disabling" },
      log,
    );

    await run(store, "on suite --stage qa", aws);

    expect(log).toEqual(buffered.slice(2).map((name) => `disable ${name}`));
  });

  it("`off` run again after it stopped before clearing the switch finishes the job", async () => {
    const log: string[] = [];
    const store = fakeSsm({ apps: { worker: { since } } }, log);

    await run(store, "off worker --stage qa", fakeLambda({}, log));

    expect(log).toEqual(["write switch"]);
    expect(store.switch()).toEqual({});
  });

  it("changes nothing when run again after it finished", async () => {
    const log: string[] = [];
    const store = fakeSsm({ apps: { worker: { since } } }, log);
    const aws = fakeLambda({ WorkerSubscriber: "Disabled" }, log);

    await run(store, "on worker --stage qa", aws);

    expect(log).toEqual([]);
  });

  it("`on` pauses what it finds, then fails naming a subscriber with no mapping", async () => {
    const log: string[] = [];
    const store = fakeSsm({}, log);
    const aws = fakeLambda({ AccountSubscriber: null }, log);

    await expect(run(store, "on suite --stage qa", aws)).rejects.toThrow(
      "no event source mapping on stage `qa` for AccountSubscriber",
    );
    expect(log).toEqual([
      "write switch",
      ...buffered
        .filter((name) => name !== "AccountSubscriber")
        .map((name) => `disable ${name}`),
    ]);
  });

  // An External App's subscriber, in its own SST app (ADR 0043), found by
  // the same tags.
  it("`on entities` writes the switch, then pauses EntitiesSubscriber", async () => {
    const log: string[] = [];
    const store = fakeSsm({}, log);
    const aws = fakeLambda({}, log);

    await run(store, "on entities --stage qa", aws);

    expect(log).toEqual(["write switch", "disable EntitiesSubscriber"]);
    expect(store.switch()).toEqual({
      apps: { entities: { since: now.toISOString() } },
    });
  });

  it("fails telling to re-vendor and deploy an External App whose subscriber has no mapping", async () => {
    const store = fakeSsm({});
    const aws = fakeLambda({ EntitiesSubscriber: null });

    await expect(run(store, "on entities --stage qa", aws)).rejects.toThrow(
      "no event source mapping on stage `qa` for EntitiesSubscriber: re-vendor Entities (`npm run vendor` in external/entities) and deploy it to `qa`",
    );
  });

  it("names both remedies when a platform and an External App's subscriber have no mapping", async () => {
    const store = fakeSsm({});
    const aws = fakeLambda({
      AccountSubscriber: null,
      EntitiesSubscriber: null,
    });

    await expect(run(store, "on suite --stage qa", aws)).rejects.toThrow(
      "no event source mapping on stage `qa` for AccountSubscriber: deploy the platform to `qa` first; for EntitiesSubscriber: re-vendor Entities (`npm run vendor` in external/entities) and deploy it to `qa`",
    );
  });

  it("`off entities` resumes EntitiesSubscriber, then clears the switch", async () => {
    const log: string[] = [];
    const store = fakeSsm({ apps: { entities: { since } } }, log);
    const aws = fakeLambda({ EntitiesSubscriber: "Disabled" }, log);

    await run(store, "off entities --stage qa", aws);

    expect(log).toEqual(["enable EntitiesSubscriber", "write switch"]);
    expect(store.switch()).toEqual({});
  });
});

describe("status with the writers", () => {
  const since = "2026-12-09T08:00:00.000Z";

  it("prints every buffered subscriber's mapping", async () => {
    const aws = fakeLambda({ WorkerSubscriber: "Disabled" });

    expect(
      await run(
        fakeSsm({ apps: { worker: { since } } }),
        "status --stage qa",
        aws,
      ),
    ).toBe(
      [
        "On qa:",
        `  worker: under Maintenance since ${since}`,
        "Buffered subscribers:",
        "  WorkerSubscriber: disabled",
        "  AccountSubscriber: enabled",
        "  HomeSubscriber: enabled",
        "  SettingsSubscriber: enabled",
        "  InboxSubscriber: enabled",
        "  AccessSubscriber: enabled",
        "  EntitiesSubscriber: enabled",
        "  TimeSubscriber: enabled",
        "  TrackSubscriber: enabled",
        "  FilesSubscriber: enabled",
        "  FilesScanResultsSubscriber: enabled",
      ].join("\n"),
    );
  });

  it("flags a subscriber running while its App is under Maintenance", async () => {
    const store = fakeSsm({ suite: { since } });

    expect(await run(store, "status --stage qa")).toContain(
      "  HomeSubscriber: enabled, but home is under Maintenance: run `npm run maintenance -- on suite --stage qa` again",
    );
  });

  it("flags a subscriber paused while its App isn't under Maintenance", async () => {
    const aws = fakeLambda({ InboxSubscriber: "Disabling" });

    expect(await run(fakeSsm({}), "status --stage qa", aws)).toContain(
      "  InboxSubscriber: disabling, but inbox isn't under Maintenance: run `npm run maintenance -- off inbox --stage qa` again",
    );
  });

  it("tells to re-vendor and deploy an External App whose subscriber has no mapping", async () => {
    const store = fakeSsm({});

    expect(
      await run(
        store,
        "status --stage qa",
        fakeLambda({ EntitiesSubscriber: null }),
      ),
    ).toContain(
      "  EntitiesSubscriber: no event source mapping (re-vendor Entities (`npm run vendor` in external/entities) and deploy it to `qa`)",
    );
  });

  it("flags a subscriber with no mapping", async () => {
    const aws = fakeLambda({ AccessSubscriber: null });

    expect(await run(fakeSsm({}), "status --stage qa", aws)).toContain(
      "  AccessSubscriber: no event source mapping (deploy the platform)",
    );
  });

  it("changes nothing", async () => {
    const log: string[] = [];
    const aws = fakeLambda({}, log);

    await run(fakeSsm({ suite: { since } }, log), "status --stage qa", aws);

    expect(log).toEqual([]);
  });
});

describe("on", () => {
  it("puts the whole suite under Maintenance", async () => {
    const store = fakeSsm({});

    await run(store, "on suite --stage qa");

    expect(store.switch()).toEqual({
      suite: { since: "2026-12-10T10:00:00.000Z" },
    });
  });

  it("puts an App under Maintenance, keeping the other entries", async () => {
    const suite = { since: "2026-12-09T08:00:00.000Z" };
    const account = { since: "2026-12-09T09:00:00.000Z", message: "Moving." };
    const store = fakeSsm({ suite, apps: { account } });

    await run(
      store,
      "on worker --stage qa --until 2026-12-10T12:00:00Z --message Upgrading",
    );

    expect(store.switch()).toEqual({
      suite,
      apps: {
        account,
        worker: {
          since: "2026-12-10T10:00:00.000Z",
          until: "2026-12-10T12:00:00.000Z",
          message: "Upgrading",
        },
      },
    });
  });

  it("changes nothing when it's run again", async () => {
    const worker = { since: "2026-12-09T08:00:00.000Z", message: "Upgrading" };
    const store = fakeSsm({ apps: { worker } });

    await run(store, "on worker --stage qa --message Upgrading");

    expect(store.switch()).toEqual({ apps: { worker } });
    expect(store.writes).toEqual([]);
  });

  it("keeps the until and message already set when run again without them", async () => {
    const worker = {
      since: "2026-12-09T08:00:00.000Z",
      until: "2026-12-10T12:00:00.000Z",
      message: "Upgrading",
    };
    const store = fakeSsm({ apps: { worker } });

    await run(store, "on worker --stage qa");

    expect(store.switch()).toEqual({ apps: { worker } });
    expect(store.writes).toEqual([]);
  });

  it("takes an `--until` with an offset, storing it in UTC", async () => {
    const store = fakeSsm({});

    await run(store, "on worker --stage qa --until 2026-12-10T12:30+01:00");
    await run(
      store,
      "on account --stage qa --until 2026-12-10T12:00:30.5-05:00",
    );

    expect(store.switch()).toEqual({
      apps: {
        worker: {
          since: "2026-12-10T10:00:00.000Z",
          until: "2026-12-10T11:30:00.000Z",
        },
        account: {
          since: "2026-12-10T10:00:00.000Z",
          until: "2026-12-10T17:00:30.500Z",
        },
      },
    });
  });

  it("keeps an until already set when run again without one, though it's past", async () => {
    const worker = {
      since: "2026-12-09T08:00:00.000Z",
      until: "2026-12-09T12:00:00.000Z",
    };
    const store = fakeSsm({ apps: { worker } });

    await run(store, "on worker --stage qa");

    expect(store.switch()).toEqual({ apps: { worker } });
    expect(store.writes).toEqual([]);
  });

  it("changes only the flag it's given, keeping the other", async () => {
    const worker = {
      since: "2026-12-09T08:00:00.000Z",
      until: "2026-12-10T12:00:00.000Z",
      message: "Upgrading",
    };
    const store = fakeSsm({ apps: { worker } });

    await run(store, "on worker --stage qa --until 2026-12-10T14:00:00Z");

    expect(store.switch()).toEqual({
      apps: { worker: { ...worker, until: "2026-12-10T14:00:00.000Z" } },
    });
  });

  it("clears the until and message by off, then on", async () => {
    const store = fakeSsm({
      apps: {
        worker: {
          since: "2026-12-09T08:00:00.000Z",
          until: "2026-12-10T12:00:00.000Z",
          message: "Upgrading",
        },
      },
    });

    await run(store, "off worker --stage qa");
    await run(store, "on worker --stage qa");

    expect(store.switch()).toEqual({
      apps: { worker: { since: now.toISOString() } },
    });
  });

  it("keeps when Maintenance started when it changes the message", async () => {
    const store = fakeSsm({
      apps: { worker: { since: "2026-12-09T08:00:00.000Z", message: "Old" } },
    });

    await run(store, "on worker --stage qa --message New");

    expect(store.switch()).toEqual({
      apps: { worker: { since: "2026-12-09T08:00:00.000Z", message: "New" } },
    });
  });
});

describe("off", () => {
  const since = "2026-12-09T08:00:00.000Z";

  it("takes an App out of Maintenance, keeping the other entries", async () => {
    const store = fakeSsm({
      suite: { since },
      apps: { worker: { since }, account: { since } },
    });

    await run(store, "off worker --stage qa");

    expect(store.switch()).toEqual({
      suite: { since },
      apps: { account: { since } },
    });
  });

  it("takes the whole suite out of Maintenance", async () => {
    const store = fakeSsm({ suite: { since }, apps: { worker: { since } } });

    await run(store, "off suite --stage qa");

    expect(store.switch()).toEqual({ apps: { worker: { since } } });
  });

  it("leaves nothing under Maintenance once the suite is out", async () => {
    const store = fakeSsm({ suite: { since } });

    await run(store, "off suite --stage qa");

    expect(store.switch()).toEqual({});
  });

  it("leaves no apps once the last App is out", async () => {
    const store = fakeSsm({ apps: { worker: { since } } });

    await run(store, "off worker --stage qa");

    expect(store.switch()).toEqual({});
  });

  it("changes nothing when it's run again", async () => {
    const store = fakeSsm({ apps: { account: { since } } });

    await run(store, "off worker --stage qa");

    expect(store.switch()).toEqual({ apps: { account: { since } } });
    expect(store.writes).toEqual([]);
  });
});

describe("on and off with Planned Maintenance", () => {
  const since = "2026-12-09T08:00:00.000Z";
  const planned = {
    suite: { at: "2026-12-15T18:00:00Z", message: "Upgrading Aurora." },
    apps: { account: { at: "2026-12-12T09:00:00Z" } },
  };

  it("`on` leaves the other targets' announcements untouched", async () => {
    const store = fakeSsm({ planned });

    await run(store, "on worker --stage qa");

    expect(store.switch()).toEqual({
      apps: { worker: { since: "2026-12-10T10:00:00.000Z" } },
      planned,
    });
  });

  it("`on` clears its App's announcement in the same write, carrying its until and message", async () => {
    const worker = {
      at: "2026-12-10T10:00:00Z",
      until: "2026-12-10T12:00:00Z",
      message: "Upgrading.",
    };
    const store = fakeSsm({ planned: { ...planned, apps: { worker } } });

    await run(store, "on worker --stage qa");

    expect(store.writes).toHaveLength(1);
    expect(store.switch()).toEqual({
      apps: {
        worker: {
          since: "2026-12-10T10:00:00.000Z",
          until: "2026-12-10T12:00:00Z",
          message: "Upgrading.",
        },
      },
      planned: { suite: planned.suite },
    });
  });

  it("`on` takes an until and message given anew over the announcement's", async () => {
    const worker = {
      at: "2026-12-10T10:00:00Z",
      until: "2026-12-10T12:00:00Z",
      message: "Upgrading.",
    };
    const store = fakeSsm({ planned: { apps: { worker } } });

    await run(
      store,
      "on worker --stage qa --until 2026-12-10T13:00Z --message Longer",
    );

    expect(store.switch()).toEqual({
      apps: {
        worker: {
          since: "2026-12-10T10:00:00.000Z",
          until: "2026-12-10T13:00:00.000Z",
          message: "Longer",
        },
      },
    });
  });

  it("`on suite` clears only the suite's announcement, carrying its message", async () => {
    const store = fakeSsm({ planned });

    await run(store, "on suite --stage qa");

    expect(store.writes).toHaveLength(1);
    expect(store.switch()).toEqual({
      suite: {
        since: "2026-12-10T10:00:00.000Z",
        message: "Upgrading Aurora.",
      },
      planned: { apps: planned.apps },
    });
  });

  it("`on` run again under Maintenance keeps the announcement of the next Planned Maintenance", async () => {
    const worker = { since, message: "Upgrading." };
    const next = { at: "2026-12-17T18:00:00Z", message: "Again." };
    const store = fakeSsm({
      apps: { worker },
      planned: { apps: { worker: next } },
    });

    await run(store, "on worker --stage qa");

    expect(store.writes).toEqual([]);
  });

  it("`off` leaves what's planned untouched", async () => {
    const store = fakeSsm({ apps: { worker: { since } }, planned });

    await run(store, "off worker --stage qa");

    expect(store.switch()).toEqual({ planned });
  });

  it("`off suite` leaves what's planned untouched", async () => {
    const store = fakeSsm({ suite: { since }, planned });

    await run(store, "off suite --stage qa");

    expect(store.switch()).toEqual({ planned });
  });
});

describe("announce", () => {
  const since = "2026-12-09T08:00:00.000Z";

  it("announces an App's Planned Maintenance, keeping the other entries", async () => {
    const suite = { at: "2026-12-15T18:00:00.000Z" };
    const store = fakeSsm({ apps: { account: { since } }, planned: { suite } });

    await run(
      store,
      "announce worker --stage qa --at 2026-12-12T18:00+01:00 --until 2026-12-12T20:00Z --message Upgrading",
    );

    expect(store.switch()).toEqual({
      apps: { account: { since } },
      planned: {
        suite,
        apps: {
          worker: {
            at: "2026-12-12T17:00:00.000Z",
            until: "2026-12-12T20:00:00.000Z",
            message: "Upgrading",
          },
        },
      },
    });
  });

  it("announces the whole suite's Planned Maintenance, keeping the Apps'", async () => {
    const worker = { at: "2026-12-12T17:00:00.000Z" };
    const store = fakeSsm({ planned: { apps: { worker } } });

    await run(store, "announce suite --stage qa --at 2026-12-15T18:00Z");

    expect(store.switch()).toEqual({
      planned: { suite: { at: "2026-12-15T18:00:00.000Z" }, apps: { worker } },
    });
  });

  it("changes nothing when it's run again", async () => {
    const store = fakeSsm({});
    const command =
      "announce worker --stage qa --at 2026-12-12T18:00Z --message Upgrading";

    await run(store, command);
    await run(store, command);

    expect(store.writes).toHaveLength(1);
  });

  it("replaces the whole entry when run again, not merging it", async () => {
    const store = fakeSsm({
      planned: {
        apps: {
          worker: {
            at: "2026-12-12T18:00:00.000Z",
            until: "2026-12-12T20:00:00.000Z",
            message: "Upgrading",
          },
        },
      },
    });

    await run(store, "announce worker --stage qa --at 2026-12-13T18:00Z");

    expect(store.switch()).toEqual({
      planned: { apps: { worker: { at: "2026-12-13T18:00:00.000Z" } } },
    });
  });

  it("is allowed while the App is under Maintenance, saying so", async () => {
    const store = fakeSsm({ apps: { worker: { since } } });

    const printed = await run(
      store,
      "announce worker --stage qa --at 2026-12-13T18:00Z",
    );

    expect(store.switch()).toEqual({
      apps: { worker: { since } },
      planned: { apps: { worker: { at: "2026-12-13T18:00:00.000Z" } } },
    });
    expect(printed).toContain(
      "worker is under Maintenance now: its banner shows once it's off",
    );
  });

  it("leaves the writers alone", async () => {
    const log: string[] = [];
    const store = fakeSsm({}, log);

    await run(
      store,
      "announce suite --stage qa --at 2026-12-13T18:00Z",
      fakeLambda({}, log),
    );

    expect(log).toEqual(["write switch"]);
  });
});

describe("unannounce", () => {
  const planned = {
    suite: { at: "2026-12-15T18:00:00.000Z" },
    apps: {
      worker: { at: "2026-12-12T18:00:00.000Z" },
      account: { at: "2026-12-13T18:00:00.000Z" },
    },
  };
  const apps = { worker: { since: "2026-12-09T08:00:00.000Z" } };

  it("withdraws an App's announcement, keeping the other entries", async () => {
    const store = fakeSsm({ apps, planned });

    await run(store, "unannounce worker --stage qa");

    expect(store.switch()).toEqual({
      apps,
      planned: {
        suite: planned.suite,
        apps: { account: planned.apps.account },
      },
    });
  });

  it("withdraws the suite's announcement, keeping the Apps'", async () => {
    const store = fakeSsm({ planned });

    await run(store, "unannounce suite --stage qa");

    expect(store.switch()).toEqual({ planned: { apps: planned.apps } });
  });

  it("leaves nothing planned once the last announcement is withdrawn", async () => {
    const store = fakeSsm({ planned: { suite: planned.suite } });

    await run(store, "unannounce suite --stage qa");

    expect(store.switch()).toEqual({});
  });

  it("changes nothing when it's run again", async () => {
    const store = fakeSsm({ apps, planned });

    await run(store, "unannounce worker --stage qa");
    await run(store, "unannounce worker --stage qa");

    expect(store.writes).toHaveLength(1);
  });
});

describe("status", () => {
  it("prints each entry in the switch", async () => {
    const store = fakeSsm({
      suite: { since: "2026-12-10T08:00:00.000Z" },
      apps: {
        worker: {
          since: "2026-12-10T09:00:00.000Z",
          until: "2026-12-10T12:00:00.000Z",
          message: "Moving Worker to a new database.",
        },
      },
    });

    expect(await printedSwitch(store, "status --stage qa")).toBe(
      [
        "On qa:",
        "  suite: under Maintenance since 2026-12-10T08:00:00.000Z",
        "  worker: under Maintenance since 2026-12-10T09:00:00.000Z, until 2026-12-10T12:00:00.000Z: Moving Worker to a new database.",
      ].join("\n"),
    );
    expect(store.writes).toEqual([]);
  });

  it("says when nothing is under Maintenance", async () => {
    expect(await printedSwitch(fakeSsm({}), "status --stage qa")).toBe(
      "On qa: nothing is under Maintenance",
    );
  });

  it("lists each announcement", async () => {
    const store = fakeSsm({
      planned: {
        suite: { at: "2026-12-15T18:00:00.000Z", message: "Upgrading Aurora." },
        apps: {
          worker: {
            at: "2026-12-12T18:00:00.000Z",
            until: "2026-12-12T20:00:00.000Z",
          },
        },
      },
    });

    expect(await printedSwitch(store, "status --stage qa")).toBe(
      [
        "On qa: nothing is under Maintenance",
        "Planned Maintenance:",
        "  suite: from 2026-12-15T18:00:00.000Z: Upgrading Aurora.",
        "  worker: from 2026-12-12T18:00:00.000Z, until 2026-12-12T20:00:00.000Z",
      ].join("\n"),
    );
    expect(store.writes).toEqual([]);
  });

  it("warns of an announcement whose start has passed", async () => {
    const store = fakeSsm({
      planned: { apps: { worker: { at: "2026-12-10T09:00:00.000Z" } } },
    });

    expect(await run(store, "status --stage qa")).toContain(
      "  worker: from 2026-12-10T09:00:00.000Z (overdue: run `npm run maintenance -- on worker --stage qa`, or `unannounce` it)",
    );
  });

  it("notes, without warning, an announcement for an App under Maintenance now", async () => {
    const store = fakeSsm({
      suite: { since: "2026-12-10T08:00:00.000Z" },
      planned: { apps: { worker: { at: "2026-12-10T09:00:00.000Z" } } },
    });

    const printed = await run(store, "status --stage qa");

    expect(printed).toContain(
      "  worker: from 2026-12-10T09:00:00.000Z (under Maintenance now)",
    );
    expect(printed).not.toContain("overdue");
  });

  it("warns of an entry over 7 days old", async () => {
    const store = fakeSsm({
      apps: { worker: { since: "2026-12-02T09:00:00Z" } },
    });

    expect(await run(store, "status --stage qa")).toContain(
      "  worker: under Maintenance since 2026-12-02T09:00:00Z (over 7 days: queued Events are lost after 14)",
    );
  });
});

describe("on and off", () => {
  it("print the switch they leave", async () => {
    const store = fakeSsm({});

    expect(await printedSwitch(store, "on worker --stage qa")).toBe(
      [
        "On qa:",
        "  worker: under Maintenance since 2026-12-10T10:00:00.000Z",
      ].join("\n"),
    );
    expect(await printedSwitch(store, "off worker --stage qa")).toBe(
      "On qa: nothing is under Maintenance",
    );
  });
});

describe("a command", () => {
  it.each([
    ["", /usage/i],
    ["pause worker --stage qa", /usage/i],
    ["on worker", /--stage/],
    ["on --stage qa", /usage/i],
    ["on payroll --stage qa", /no App `payroll`/],
    ["on shell --stage qa", /no App `shell`/],
    ["on worker --stage qa --until soon", /--until/],
    ["on worker --stage qa --until 2026-12-10", /--until/],
    ["on worker --stage qa --until 2026-12-10T12:00", /--until/],
    ["on worker --stage qa --until 2026-12-10T12:00:00", /--until/],
    ["on worker --stage qa --until 2026-12-10T12:00+0100", /--until/],
    ["on worker --stage qa --until 2026-12-10T25:00Z", /--until/],
    ["on worker --stage qa --until 2026-02-30T12:00Z", /--until/],
    ["on worker --stage qa --until 2026-12-10T09:00:00Z", /--until/],
    ["on worker --stage qa --until 2026-12-10T10:00:00Z", /--until/],
    ["off worker --stage qa --message Done", /--message/],
    ["status worker --stage qa", /usage/i],
    ["announce worker --stage qa", /--at/],
    ["announce --stage qa --at 2026-12-12T18:00Z", /usage/i],
    ["announce worker --stage qa --at tomorrow", /--at/],
    ["announce worker --stage qa --at 2026-12-12T18:00", /--at/],
    ["announce worker --stage qa --at 2026-12-10T09:00Z", /--at/],
    [
      "announce worker --stage qa --at 2026-12-12T18:00Z --until 6pm",
      /--until/,
    ],
    [
      "announce worker --stage qa --at 2026-12-12T18:00Z --until 2026-12-12T18:00Z",
      /--until/,
    ],
    [
      "announce worker --stage qa --at 2026-12-12T18:00Z --until 2026-12-12T17:00Z",
      /--until/,
    ],
    ["on worker --stage qa --at 2026-12-12T18:00Z", /--at/],
    ["unannounce worker --stage qa --message Done", /--message/],
    ["unannounce worker --stage qa --at 2026-12-12T18:00Z", /--at/],
    ["unannounce --stage qa", /usage/i],
  ])("`%s` is refused", async (command, error) => {
    const store = fakeSsm({});

    await expect(run(store, command)).rejects.toThrow(error);
    expect(store.writes).toEqual([]);
  });

  it("refuses an `--until` with no offset, giving an example", async () => {
    const store = fakeSsm({});

    await expect(
      run(store, "on worker --stage qa --until 2026-12-10T12:00"),
    ).rejects.toThrow(
      "`--until` needs a date, a time and an offset, like 2026-12-10T12:00Z or 2026-12-10T12:00+01:00",
    );
  });

  it("refuses an `--until` already past", async () => {
    await expect(
      run(fakeSsm({}), "on worker --stage qa --until 2026-12-10T09:59:59Z"),
    ).rejects.toThrow(
      "`--until` is 2026-12-10T09:59:59.000Z, already past: say a time ahead",
    );
  });

  it("refuses an `--until` in a loose format, writing nothing", async () => {
    const store = fakeSsm({});

    await expect(
      maintenance(
        ["on", "worker", "--stage", "qa", "--until", "Dec 10 2026 12:00"],
        { ssm: store.ssm, lambda: fakeLambda().lambda, now: () => now },
      ),
    ).rejects.toThrow(/--until/);
    expect(store.writes).toEqual([]);
  });

  it("gives the usage of every command, and the order for planned work", async () => {
    const refusal = run(fakeSsm({}), "pause worker --stage qa");

    await expect(refusal).rejects.toThrow(
      /announce <app>\|suite --stage <stage> --at <time> \[--until <time>\] \[--message <text>\]/,
    );
    await expect(refusal).rejects.toThrow(/unannounce <app>\|suite/);
    await expect(refusal).rejects.toThrow(
      /`announce` it, then at the time `on`, deploy, check\s+with `status`, and `off`/,
    );
  });

  it("refuses an `--at` already past", async () => {
    await expect(
      run(fakeSsm({}), "announce worker --stage qa --at 2026-12-10T09:59Z"),
    ).rejects.toThrow(
      "`--at` is 2026-12-10T09:59:00.000Z, already past: say a time ahead",
    );
  });

  it("refuses an `--until` not after `--at`", async () => {
    await expect(
      run(
        fakeSsm({}),
        "announce worker --stage qa --at 2026-12-12T18:00Z --until 2026-12-12T18:00+01:00",
      ),
    ).rejects.toThrow(
      "`--until` is 2026-12-12T17:00:00.000Z, not after `--at` (2026-12-12T18:00:00.000Z): say a later time",
    );
  });

  it("is refused on a stage without the switch", async () => {
    await expect(run(fakeSsm(undefined), "status --stage qa")).rejects.toThrow(
      "no Maintenance switch on stage `qa`: deploy the platform to `qa` first",
    );
  });

  it("is refused when the switch isn't JSON, writing nothing", async () => {
    const store = fakeSsm([]);

    await expect(run(store, "on worker --stage qa")).rejects.toThrow();
    expect(store.writes).toEqual([]);
  });
});
