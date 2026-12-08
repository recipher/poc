// @vitest-environment node
import { readdir } from "node:fs/promises";
import { migrate, SYSTEM } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { createWorkerData } from "../app/data/workers.server.ts";
import { migrations } from "./migrations/index.ts";
import { workers as seeded } from "./seed.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

describe("creating the History", () => {
  it("starts each existing Worker's History with one Change by System, at its version, holding its fields", async () => {
    const options = {
      app: "worker",
      appPassword: appConnection("worker").password,
      migrations,
    };
    const sanne = seeded.find((worker) => worker.name === "Sanne Visser")!;
    // Back to before the History, past its reason, with a Worker moved on
    // since it was seeded.
    await migrate(owner, { ...options, direction: "down" });
    await migrate(owner, { ...options, direction: "down" });
    await owner
      .updateTable("workers")
      .set({ archived: true, role: "Site manager", version: 4 })
      .where("id", "=", sanne.id)
      .execute();

    await migrate(owner, options);

    const data = createWorkerData(app, SYSTEM, memoryPublisher());
    const { id, ...fields } = sanne;
    expect((await data.listChanges(id)).changes).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "started",
        version: 4,
        by: SYSTEM,
        at: expect.any(Date),
        before: null,
        after: { ...fields, role: "Site manager", archived: true },
      },
    ]);
    for (const worker of seeded) {
      const { changes } = await data.listChanges(worker.id);
      expect(changes).toEqual([
        expect.objectContaining({
          kind: "started",
          by: SYSTEM,
          version: worker.id === id ? 4 : 1,
        }),
      ]);
    }
  });
});
