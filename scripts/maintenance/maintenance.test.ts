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
 * (none at all when it's undefined), recording each value written.
 */
function fakeSsm(value: unknown) {
  const parameters = new Map<string, string>();
  if (value !== undefined) parameters.set(parameter, JSON.stringify(value));
  const writes: string[] = [];
  const ssm = {
    async send(command: GetParameterCommand | PutParameterCommand) {
      const name = command.input.Name ?? "";
      if (command instanceof PutParameterCommand) {
        if (!command.input.Overwrite) throw new Error("not overwriting");
        writes.push(command.input.Value ?? "");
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

/** Runs `npm run maintenance -- <command>`, returning what it printed. */
async function run(store: ReturnType<typeof fakeSsm>, command: string) {
  const lines: string[] = [];
  await maintenance(command.split(" "), {
    ssm: store.ssm,
    now: () => now,
    print: (line) => lines.push(line),
  });
  return lines.join("\n");
}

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

    expect(await run(store, "status --stage qa")).toBe(
      [
        "On qa:",
        "  suite: under Maintenance since 2026-12-10T08:00:00.000Z",
        "  worker: under Maintenance since 2026-12-10T09:00:00.000Z, until 2026-12-10T12:00:00.000Z: Moving Worker to a new database.",
      ].join("\n"),
    );
    expect(store.writes).toEqual([]);
  });

  it("says when nothing is under Maintenance", async () => {
    expect(await run(fakeSsm({}), "status --stage qa")).toBe(
      "On qa: nothing is under Maintenance",
    );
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

    expect(await run(store, "on worker --stage qa")).toBe(
      [
        "On qa:",
        "  worker: under Maintenance since 2026-12-10T10:00:00.000Z",
      ].join("\n"),
    );
    expect(await run(store, "off worker --stage qa")).toBe(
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
    ["off worker --stage qa --message Done", /--message/],
    ["status worker --stage qa", /usage/i],
  ])("`%s` is refused", async (command, error) => {
    const store = fakeSsm({});

    await expect(run(store, command)).rejects.toThrow(error);
    expect(store.writes).toEqual([]);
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
