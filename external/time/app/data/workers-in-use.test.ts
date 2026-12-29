// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "./policies.server.ts";
import { workersWithPolicies } from "./workers-in-use.server.ts";

// The Workers the daily jobs go through: those in use, each with their
// Effective Policy today. Sanne Visser is Archived here; José Alvarado
// left on 31 March 2026; Kenji Watanabe leaves on 31 March 2027.
// Catalina Muñoz is in Chile, on Acme Construction.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const named = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const sanne = named("Sanne Visser");
const jose = named("José Alvarado");
const kenji = named("Kenji Watanabe");
const catalina = named("Catalina Muñoz");

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

await owner
  .updateTable("workerCopies")
  .set({ archived: true })
  .where("id", "=", sanne.id)
  .execute();

const ids = ({ workers }: { workers: readonly { id: string }[] }) =>
  workers.map(({ id }) => id);

describe("The Workers in use, with their Effective Policy", () => {
  it("leaves out an Archived Worker, and one who has left by today", async () => {
    const workers = ids(await workersWithPolicies(db, "2026-06-01"));
    expect(workers).toContain(kenji.id);
    expect(workers).not.toContain(jose.id);
    expect(workers).not.toContain(sanne.id);
    expect(workers).toHaveLength(seededWorkers.length - 2);
    expect(workers).toEqual([...workers].sort());
  });

  it("keeps one who has left, when asked, but never an Archived one", async () => {
    const workers = ids(
      await workersWithPolicies(db, "2026-06-01", { includingLeft: true }),
    );
    expect(workers).toContain(jose.id);
    expect(workers).not.toContain(sanne.id);
  });

  it("keeps one leaving today", async () => {
    const workers = ids(await workersWithPolicies(db, "2027-03-31"));
    expect(workers).toContain(kenji.id);
  });

  it("gives each their Effective Policy, without their Account's while it's Archived", async () => {
    const policies = createPoliciesData(db, alice, memoryPublisher());
    const added = await policies.addPolicy({
      country: "CL",
      region: null,
      accountId: catalina.accountId!,
    });
    if (!added.ok) throw new Error("Acme's Policy in Chile was refused");
    const stackOf = async () => {
      const { workers } = await workersWithPolicies(db, "2026-06-01");
      const found = workers.find(({ id }) => id === catalina.id)!;
      return found.policy.stack.map(({ id }) => id);
    };

    expect(await stackOf()).toContain(added.value.id);

    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", catalina.accountId!)
      .execute();
    expect(await stackOf()).not.toContain(added.value.id);
  });
});
