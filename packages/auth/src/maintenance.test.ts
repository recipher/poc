import {
  GetParameterCommand,
  ParameterNotFound,
  type SSMClient,
} from "@aws-sdk/client-ssm";
import { describe, expect, it, vi } from "vitest";

import {
  maintenanceReader,
  maintenanceSource,
  writerPaused,
} from "./maintenance";

const worker = {
  since: "2026-12-10T09:00:00Z",
  until: "2026-12-10T11:00:00Z",
  message: "Moving Worker to a new database.",
};
const suite = { since: "2026-12-10T08:00:00Z", message: "Upgrading Aurora." };

/** A reader over values that `values` hands out in turn, on a clock we move. */
function setUp(...values: (string | undefined | Error)[]) {
  let now = Date.parse("2026-12-10T10:00:00Z");
  const fetch = vi.fn(async () => {
    const value = values.length > 1 ? values.shift() : values[0];
    if (value instanceof Error) throw value;
    return value;
  });
  const reader = maintenanceReader({ fetch, now: () => now });
  return {
    reader,
    fetch,
    tick: (seconds: number) => {
      now += seconds * 1000;
    },
  };
}

describe("the switch reader", () => {
  it("serves normally with no value", async () => {
    const { reader } = setUp(undefined);

    expect(await reader.app("worker")).toBeUndefined();
    expect(await reader.shell()).toBeUndefined();
    expect(await reader.apps()).toEqual({});
  });

  it("puts an App under Maintenance with its entry's until and message, and no other App", async () => {
    const { reader } = setUp(JSON.stringify({ apps: { worker } }));

    expect(await reader.app("worker")).toEqual(worker);
    expect(await reader.app("account")).toBeUndefined();
    expect(await reader.apps()).toEqual({ worker });
  });

  it("leaves the Shell open while only an App is under Maintenance", async () => {
    const { reader } = setUp(JSON.stringify({ apps: { worker } }));

    expect(await reader.shell()).toBeUndefined();
  });

  it("puts the Shell and every App under the suite's entry, which wins over an App's", async () => {
    const { reader } = setUp(JSON.stringify({ suite, apps: { worker } }));

    expect(await reader.shell()).toEqual(suite);
    expect(await reader.app("account")).toEqual(suite);
    expect(await reader.app("worker")).toEqual(suite);
  });

  it("reads the value again only after 30 s", async () => {
    const { reader, fetch, tick } = setUp(
      undefined,
      JSON.stringify({ apps: { worker } }),
    );

    expect(await reader.app("worker")).toBeUndefined();
    tick(29);
    expect(await reader.app("worker")).toBeUndefined();
    tick(1);
    expect(await reader.app("worker")).toEqual(worker);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reads the value once for requests that arrive together", async () => {
    const { reader, fetch } = setUp(JSON.stringify({ apps: { worker } }));

    await Promise.all([reader.app("worker"), reader.shell(), reader.apps()]);

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps its last value when a read fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { reader, tick } = setUp(
      JSON.stringify({ apps: { worker } }),
      new Error("SSM is unreachable"),
      "not JSON",
    );

    expect(await reader.app("worker")).toEqual(worker);
    tick(30);
    expect(await reader.app("worker")).toEqual(worker);
    tick(30);
    expect(await reader.app("worker")).toEqual(worker);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("serves normally when a read fails before any value", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { reader, tick } = setUp(
      new Error("SSM is unreachable"),
      JSON.stringify({ apps: { worker } }),
    );

    expect(await reader.app("worker")).toBeUndefined();
    tick(30);
    expect(await reader.app("worker")).toEqual(worker);
    error.mockRestore();
  });

  it("ignores an entry without a since, and entries of the wrong shape", async () => {
    const { reader } = setUp(
      JSON.stringify({
        suite: {},
        apps: { worker: "on", account: { since: 1 } },
      }),
    );

    expect(await reader.shell()).toBeUndefined();
    expect(await reader.apps()).toEqual({});
  });
});

describe("what's planned", () => {
  const plannedSuite = {
    at: "2026-12-15T18:00:00Z",
    until: "2026-12-15T20:00:00Z",
    message: "Upgrading Aurora.",
  };
  const plannedWorker = { at: "2026-12-12T09:00:00Z" };

  it("is nothing with no value, or none planned", async () => {
    expect(await setUp(undefined).reader.planned()).toEqual({ apps: {} });
    expect(
      await setUp(JSON.stringify({ apps: { worker } })).reader.planned(),
    ).toEqual({ apps: {} });
  });

  it("gives the suite's and each App's planned entries, both when both exist", async () => {
    const { reader } = setUp(
      JSON.stringify({
        planned: { suite: plannedSuite, apps: { worker: plannedWorker } },
      }),
    );

    expect(await reader.planned()).toEqual({
      suite: plannedSuite,
      apps: { worker: plannedWorker },
    });
  });

  it("gives an App's own planned entry beside the suite's, neither winning", async () => {
    const { reader } = setUp(
      JSON.stringify({
        planned: { suite: plannedSuite, apps: { worker: plannedWorker } },
      }),
    );

    expect(await reader.plannedFor("worker")).toEqual({
      suite: plannedSuite,
      app: plannedWorker,
    });
    expect(await reader.plannedFor("account")).toEqual({
      suite: plannedSuite,
    });
  });

  it("puts nothing under Maintenance, nor pauses any writer", async () => {
    const value = {
      planned: { suite: plannedSuite, apps: { worker: plannedWorker } },
    };
    const { reader } = setUp(JSON.stringify(value));

    expect(await reader.shell()).toBeUndefined();
    expect(await reader.app("worker")).toBeUndefined();
    expect(await reader.apps()).toEqual({});
    expect(await writerPaused("worker", reader)()).toBe(false);
    expect(await writerPaused("shell", reader)()).toBe(false);
  });

  it("is read with the switch, from the same 30 s cache", async () => {
    const { reader, fetch, tick } = setUp(
      undefined,
      JSON.stringify({ planned: { suite: plannedSuite } }),
    );

    expect(await reader.shell()).toBeUndefined();
    expect(await reader.planned()).toEqual({ apps: {} });
    tick(30);
    expect(await reader.planned()).toEqual({
      suite: plannedSuite,
      apps: {},
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("is nothing when a read fails before any value", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { reader } = setUp(new Error("SSM is unreachable"));

    expect(await reader.planned()).toEqual({ apps: {} });
    expect(await reader.plannedFor("worker")).toEqual({});
    error.mockRestore();
  });

  it("ignores a planned entry without an at, and entries of the wrong shape", async () => {
    const { reader } = setUp(
      JSON.stringify({
        planned: {
          suite: { until: "2026-12-15T20:00:00Z" },
          apps: { worker: "soon", account: { at: 1 } },
        },
      }),
    );

    expect(await reader.planned()).toEqual({ apps: {} });
  });
});

describe("the switch's source", () => {
  it("is POC_MAINTENANCE when it's set", async () => {
    const value = JSON.stringify({ apps: { worker } });

    expect(await maintenanceSource({ POC_MAINTENANCE: value })()).toBe(value);
  });

  it("has no value without POC_MAINTENANCE or a parameter", async () => {
    expect(await maintenanceSource({})()).toBeUndefined();
  });

  const parameter = "/poc/qa/platform/maintenance";

  /** An SSM client holding `value` in the parameter, or none. */
  function ssm(value?: string) {
    const send = vi.fn(async (command: GetParameterCommand) => {
      if (command.input.Name !== parameter || value === undefined) {
        throw new ParameterNotFound({ message: "", $metadata: {} });
      }
      return { Parameter: { Name: parameter, Value: value } };
    });
    return { send } as unknown as SSMClient & { send: typeof send };
  }

  it("is the platform's parameter when POC_MAINTENANCE isn't set", async () => {
    const value = JSON.stringify({ suite });

    const source = maintenanceSource(
      { POC_MAINTENANCE_PARAMETER: parameter },
      ssm(value),
    );

    expect(await source()).toBe(value);
  });

  it("prefers POC_MAINTENANCE to the parameter", async () => {
    const client = ssm(JSON.stringify({ suite }));
    const value = JSON.stringify({ apps: { worker } });

    const source = maintenanceSource(
      { POC_MAINTENANCE: value, POC_MAINTENANCE_PARAMETER: parameter },
      client,
    );

    expect(await source()).toBe(value);
    expect(client.send).not.toHaveBeenCalled();
  });

  it("has no value when the parameter doesn't exist", async () => {
    const source = maintenanceSource(
      { POC_MAINTENANCE_PARAMETER: parameter },
      ssm(),
    );

    expect(await source()).toBeUndefined();
  });

  it("keeps failing open when SSM can't be read", async () => {
    const client = ssm(JSON.stringify({ suite }));
    client.send.mockRejectedValueOnce(new Error("AccessDenied"));
    let now = Date.parse("2026-12-10T10:00:00Z");
    const reader = maintenanceReader({
      fetch: maintenanceSource(
        { POC_MAINTENANCE_PARAMETER: parameter },
        client,
      ),
      now: () => now,
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await reader.shell()).toBeUndefined();
    now += 30_000;
    expect(await reader.shell()).toEqual(suite);
    expect(error).toHaveBeenCalledOnce();
  });
});

describe("a background writer's pause", () => {
  const reader = (value: object) =>
    maintenanceReader({ fetch: async () => JSON.stringify(value) });

  it("pauses an App's writers under its own entry or the suite's", async () => {
    expect(await writerPaused("worker", reader({ apps: { worker } }))()).toBe(
      true,
    );
    expect(await writerPaused("worker", reader({ suite }))()).toBe(true);
  });

  it("runs an App's writers while another App, or nothing, is under Maintenance", async () => {
    expect(await writerPaused("account", reader({ apps: { worker } }))()).toBe(
      false,
    );
    expect(await writerPaused("account", reader({}))()).toBe(false);
  });

  it("pauses the Shell's writers under the suite's entry only", async () => {
    expect(await writerPaused("shell", reader({ suite }))()).toBe(true);
    expect(
      await writerPaused("shell", reader({ apps: { worker, shell: suite } }))(),
    ).toBe(false);
  });
});
