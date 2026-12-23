// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { PayrollProviderInput } from "./payroll-provider-input.server.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases edit, Archive and restore Payroll providers, so they get their
// own database. Each case adds its own.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

/** Adds a Payroll provider, returning its id. */
async function add(input: PayrollProviderInput) {
  const added = await data.addPayrollProvider(input);
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/** The kinds and versions of the Payroll provider's Changes, newest first. */
async function kindsOf(id: string) {
  const { changes } = await data.listPayrollProviderChanges(id);
  return changes.map(({ kind, version }) => [kind, version]);
}

describe("editPayrollProvider", () => {
  it("saves its name, kind and Country, by the User, with an Edited Change of only what changed, announcing it", async () => {
    const id = await add({
      name: "Paie Parisienne",
      kind: "external",
      country: "FR",
      region: null,
    });

    const edited = await data.editPayrollProvider(id, {
      name: "Paie de Paris",
      kind: "external",
      country: "BE",
      region: null,
    });

    expect(edited).toEqual({
      ok: true,
      value: {
        id,
        name: "Paie de Paris",
        kind: "external",
        country: "BE",
        region: null,
        archived: false,
      },
    });
    expect(await data.findPayrollProvider(id)).toEqual(
      edited.ok && edited.value,
    );
    expect(
      await owner
        .selectFrom("payrollProviders")
        .select(["version", "updatedBy"])
        .where("id", "=", id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ version: 2, updatedBy: alice });
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        record: "payroll-provider",
        kind: "edited",
        version: 2,
        by: alice,
        before: { name: "Paie Parisienne", country: "FR" },
        after: { name: "Paie de Paris", country: "BE" },
      }),
    );
    expect(
      await owner.selectFrom("outbox").select("detailType").execute(),
    ).toEqual([]);
    expect(publisher.published.at(-1)?.detailType).toBe(
      "Payroll provider changed",
    );
  });

  it("changes its kind", async () => {
    const id = await add({
      name: "Kind Payroll",
      kind: "external",
      country: "FR",
      region: null,
    });

    await data.editPayrollProvider(id, {
      name: "Kind Payroll",
      kind: "internal",
      country: "FR",
      region: null,
    });

    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes[0]).toMatchObject({
      kind: "edited",
      before: { kind: "external" },
      after: { kind: "internal" },
    });
  });

  it("writes nothing for a save that changes nothing", async () => {
    const input = {
      name: "Still Payroll",
      kind: "internal",
      country: "FR",
      region: null,
    } as const;
    const id = await add(input);

    expect(await data.editPayrollProvider(id, input)).toEqual({
      ok: true,
      value: { id, ...input, archived: false },
    });
    expect(await kindsOf(id)).toEqual([["added", 1]]);
  });

  it("lets the last save win", async () => {
    const input = {
      name: "Twice Payroll",
      kind: "internal",
      country: "FR",
      region: null,
    } as const;
    const id = await add(input);

    await data.editPayrollProvider(id, { ...input, name: "Twice Payroll SA" });
    await data.editPayrollProvider(id, { ...input, name: "Twice Payroll SAS" });

    expect(await data.findPayrollProvider(id)).toMatchObject({
      name: "Twice Payroll SAS",
    });
    expect(await kindsOf(id)).toEqual([
      ["edited", 3],
      ["edited", 2],
      ["added", 1],
    ]);
  });
});

describe("editPayrollProvider's refusals", () => {
  it("refuses an unknown or malformed id", async () => {
    const input = {
      name: "Nobody",
      kind: "internal",
      country: "FR",
      region: null,
    } as const;

    expect(
      await data.editPayrollProvider("01KJZZZZZZZZZZZZZZZZZZZZZZ", input),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.editPayrollProvider("not-an-id", input)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("refuses an Archived one, changing nothing", async () => {
    const input = {
      name: "Gone Payroll",
      kind: "internal",
      country: "FR",
      region: null,
    } as const;
    const id = await add(input);
    await data.archivePayrollProvider(id);

    expect(
      await data.editPayrollProvider(id, { ...input, name: "Back Payroll" }),
    ).toEqual({ ok: false, failure: "archived" });
    expect(await data.findPayrollProvider(id)).toMatchObject({
      name: "Gone Payroll",
    });
    expect(await kindsOf(id)).toEqual([
      ["archived", 2],
      ["added", 1],
    ]);
  });

  it("refuses a name another in its Country has, ignoring case, naming it, and writes nothing", async () => {
    const id = await add({
      name: "Clash Payroll",
      kind: "external",
      country: "GB",
      region: null,
    });

    expect(
      await data.editPayrollProvider(id, {
        name: "recipher payroll",
        kind: "external",
        country: "GB",
        region: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Recipher Payroll", archived: false },
    });
    expect(await data.findPayrollProvider(id)).toMatchObject({
      name: "Clash Payroll",
    });
    expect(await kindsOf(id)).toEqual([["added", 1]]);
  });

  it("says when the holder is Archived", async () => {
    const held = await add({
      name: "Held Payroll",
      kind: "external",
      country: "IE",
      region: null,
    });
    await data.archivePayrollProvider(held);
    const id = await add({
      name: "Holder Payroll",
      kind: "external",
      country: "IE",
      region: null,
    });

    expect(
      await data.editPayrollProvider(id, {
        name: "HELD payroll",
        kind: "external",
        country: "IE",
        region: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Held Payroll", archived: true },
    });
  });

  it("refuses a move to a Country where its name is taken", async () => {
    const id = await add({
      name: "Recipher Payroll",
      kind: "internal",
      country: "FR",
      region: null,
    });

    expect(
      await data.editPayrollProvider(id, {
        name: "Recipher Payroll",
        kind: "internal",
        country: "GB",
        region: null,
      }),
    ).toMatchObject({ ok: false, failure: "nameTaken" });
  });

  it("lets it keep its own name, recased", async () => {
    const id = await add({
      name: "Recase payroll",
      kind: "internal",
      country: "FR",
      region: null,
    });

    expect(
      await data.editPayrollProvider(id, {
        name: "Recase Payroll",
        kind: "internal",
        country: "FR",
        region: null,
      }),
    ).toMatchObject({ ok: true, value: { name: "Recase Payroll" } });
  });
});

describe("archivePayrollProvider", () => {
  it("Archives it, by the User: it leaves the list but still opens, with an Archived Change, announcing it", async () => {
    const id = await add({
      name: "Archivable Payroll",
      kind: "external",
      country: "FR",
      region: null,
    });

    expect(await data.archivePayrollProvider(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: true }),
    });
    expect(await data.findPayrollProvider(id)).toMatchObject({
      archived: true,
    });
    expect(
      (await data.searchPayrollProviders("Archivable")).payrollProviders,
    ).toEqual([]);
    expect(
      (await data.searchPayrollProviders("Archivable", { archived: true }))
        .payrollProviders,
    ).toEqual([expect.objectContaining({ id })]);
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        kind: "archived",
        version: 2,
        by: alice,
        before: { archived: false },
        after: { archived: true },
      }),
    );
    expect(publisher.published.at(-1)?.detailType).toBe(
      "Payroll provider archived",
    );
  });

  it("writes nothing and adds no Change for one already Archived", async () => {
    const id = await add({
      name: "Twice Archived",
      kind: "external",
      country: "FR",
      region: null,
    });
    await data.archivePayrollProvider(id);

    expect(await data.archivePayrollProvider(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: true }),
    });
    expect(await kindsOf(id)).toEqual([
      ["archived", 2],
      ["added", 1],
    ]);
  });

  it("refuses an unknown or malformed id as not found", async () => {
    expect(
      await data.archivePayrollProvider("01KJZZZZZZZZZZZZZZZZZZZZZZ"),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.archivePayrollProvider("not-an-id")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("restorePayrollProvider", () => {
  it("restores it to the list, by the User, with a Restored Change", async () => {
    const id = await add({
      name: "Restorable Payroll",
      kind: "external",
      country: "FR",
      region: null,
    });
    await data.archivePayrollProvider(id);

    expect(await data.restorePayrollProvider(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: false }),
    });
    expect(
      (await data.searchPayrollProviders("Restorable")).payrollProviders,
    ).toEqual([expect.objectContaining({ id })]);
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        kind: "restored",
        version: 3,
        by: alice,
        before: { archived: true },
        after: { archived: false },
      }),
    );
  });

  it("writes nothing and adds no Change for one that isn't Archived", async () => {
    const id = await add({
      name: "Open Payroll",
      kind: "external",
      country: "FR",
      region: null,
    });

    expect(await data.restorePayrollProvider(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: false }),
    });
    expect(await kindsOf(id)).toEqual([["added", 1]]);
  });

  it("refuses an unknown id as not found", async () => {
    expect(
      await data.restorePayrollProvider("01KJZZZZZZZZZZZZZZZZZZZZZZ"),
    ).toEqual({ ok: false, failure: "notFound" });
  });
});
