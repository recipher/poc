import { describe, expect, it } from "vitest";

import { reconcileArgs, tunnelledDatabase } from "./reconcile.ts";

const apps = ["worker", "account"];

describe("reconcileArgs", () => {
  it("reads the stage and each App's tunnel port", () => {
    expect(
      reconcileArgs(
        ["--stage", "qa", "--worker-port", "15432", "--account-port=15433"],
        apps,
      ),
    ).toEqual({ stage: "qa", ports: { worker: 15432, account: 15433 } });
  });

  it("refuses no stage", () => {
    expect(() =>
      reconcileArgs(["--worker-port", "1", "--account-port", "2"], apps),
    ).toThrow("--stage");
  });

  it("refuses an App without its port", () => {
    expect(() =>
      reconcileArgs(["--stage", "qa", "--worker-port", "15432"], apps),
    ).toThrow("--account-port");
  });

  it("refuses a port that isn't one", () => {
    expect(() =>
      reconcileArgs(
        ["--stage", "qa", "--worker-port", "x", "--account-port", "2"],
        apps,
      ),
    ).toThrow("--worker-port");
  });

  it("refuses an argument it doesn't know", () => {
    expect(() =>
      reconcileArgs(
        ["--stage", "qa", "--worker-port", "1", "--account-port", "2", "x"],
        apps,
      ),
    ).toThrow("x");
  });
});

describe("tunnelledDatabase", () => {
  const link = {
    host: "worker-cluster.eu-west-2.rds.amazonaws.com",
    port: 5432,
    database: "worker",
    user: "worker_app",
    password: "secret",
    ssl: true,
  };

  it("connects as the App's link says, through the tunnel's local port, over TLS", () => {
    expect(
      tunnelledDatabase(
        {
          SST_RESOURCE_WorkerDatabase: JSON.stringify({
            ...link,
            type: "sst.sst.Linkable",
          }),
        },
        "worker",
        15432,
      ),
    ).toEqual({
      host: "localhost",
      port: 15432,
      database: "worker",
      user: "worker_app",
      password: "secret",
      ssl: "no-verify",
    });
  });

  it("says the stage has no such database without the link", () => {
    expect(() => tunnelledDatabase({}, "account", 15433)).toThrow(
      "AccountDatabase",
    );
  });
});
