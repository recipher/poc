import { describe, expect, it } from "vitest";

import { localDatabase, localRoleDatabase } from "./local-database";

// `sst dev`'s links must carry the local container's values, which the
// `db:*` scripts provision and Isolation reads through `sst shell` (#75).
describe("localDatabase", () => {
  it.each(["worker", "account", "home", "settings", "service"] as const)(
    "links %s to its own database on the local container, as its read-only role",
    (app) => {
      expect(localDatabase(app)).toEqual({
        host: "localhost",
        port: 5433,
        database: app,
        user: `${app}_app`,
        password: `${app}_app`,
        ssl: false,
      });
    },
  );

  it("links to another of the App's databases, such as e2e's", () => {
    expect(localDatabase("worker", "worker_e2e")).toMatchObject({
      database: "worker_e2e",
      user: "worker_app",
    });
  });
});

describe("localRoleDatabase", () => {
  it("links a delete role to its App's database on the local container, with its name for its password", () => {
    expect(localRoleDatabase("service", "service_retention")).toEqual({
      host: "localhost",
      port: 5433,
      database: "service",
      user: "service_retention",
      password: "service_retention",
      ssl: false,
    });
  });
});
