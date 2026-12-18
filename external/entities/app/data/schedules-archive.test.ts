// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The cases add Legal Entities, generate their Schedules, then Archive and
// restore them, so they get their own database. Each uses a Country of its
// own, with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());
const asBob = createEntitiesData(db, bob, memoryPublisher<LegalEntityEvent>());

/** Today: Friday 11 December 2026, so Dec 2026 is the first period. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const range = { from: "2026-12-01", to: "2027-02-01" };

/** The History of the Pay group's Schedules for the period starting `first`. */
async function changesOf(payGroupId: string, first: string) {
  const { changes } = await readHistory(db, {
    record: "schedule",
    id: `${payGroupId}/${first}`,
  });
  return changes;
}

/** The Pay group's Schedules by period: its Draft's id and its versions' states. */
async function schedulesOf(payGroupId: string) {
  return Object.fromEntries(
    (await data.listSchedules(payGroupId)).map(({ first, draft, versions }) => [
      first,
      { draft: draft !== undefined, versions: versions.map((v) => v.state) },
    ]),
  );
}

/**
 * A Legal Entity in `country` with two Monthly Pay groups, each with
 * Drafts for Dec 2026 to Feb 2027 but the first's Dec 2026, which is Live.
 */
async function archivable(country: Country) {
  const { legalEntityId, payGroupId, milestoneSetId } =
    await addSchedulablePayGroup(owner, data, country);
  const second = await data.addPayGroup(legalEntityId, {
    ...monthlyPayGroup,
    name: "Second monthly",
    milestoneSetId,
  });
  if (!second.ok) throw new Error(second.failure);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  await data.generateSchedules(regularCycleOf(payGroupId), range);
  const [december] = await data.listSchedules(payGroupId);
  await data.approveSchedules(payGroupId, [december!.draft!.id]);
  await data.generateSchedules(regularCycleOf(second.value.id), range);
  return { legalEntityId, payGroupId, secondId: second.value.id };
}

describe("archiving a Pay group", () => {
  it("discards its Drafts, each with a Change by whoever archived it, leaving its Live Schedules", async () => {
    const { legalEntityId, payGroupId, secondId } = await archivable("HU");

    expect((await asBob.archivePayGroup(legalEntityId, payGroupId)).ok).toBe(
      true,
    );

    expect(await schedulesOf(payGroupId)).toEqual({
      "2026-12-01": { draft: false, versions: ["live"] },
    });
    const [discarded] = await changesOf(payGroupId, "2027-01-01");
    expect(discarded).toEqual(
      expect.objectContaining({
        kind: "discarded",
        by: bob,
        reason: "Pay group archived",
        after: {},
      }),
    );
    expect(
      (await changesOf(payGroupId, "2026-12-01")).map(({ kind }) => kind),
    ).toEqual(["approved", "generated"]);
    // The other Pay group's Drafts stay.
    expect(Object.keys(await schedulesOf(secondId))).toHaveLength(3);
  });

  it("brings nothing back once restored", async () => {
    const { legalEntityId, payGroupId } = await archivable("RO");
    await data.archivePayGroup(legalEntityId, payGroupId);

    await data.restorePayGroup(legalEntityId, payGroupId);

    expect(await schedulesOf(payGroupId)).toEqual({
      "2026-12-01": { draft: false, versions: ["live"] },
    });
    expect(
      (await changesOf(payGroupId, "2027-01-01")).map(({ kind }) => kind),
    ).toEqual(["discarded", "generated"]);
  });
});

describe("archiving a Legal Entity", () => {
  it("discards every Draft of its Pay groups, each with a Change by whoever archived it", async () => {
    const { legalEntityId, payGroupId, secondId } = await archivable("GR");

    await asBob.archiveLegalEntity(legalEntityId);

    expect(await schedulesOf(payGroupId)).toEqual({
      "2026-12-01": { draft: false, versions: ["live"] },
    });
    expect(await schedulesOf(secondId)).toEqual({});
    for (const [id, first] of [
      [payGroupId, "2027-02-01"],
      [secondId, "2026-12-01"],
    ] as const) {
      const [discarded] = await changesOf(id, first);
      expect(discarded).toEqual(
        expect.objectContaining({
          kind: "discarded",
          by: bob,
          reason: "Legal entity archived",
        }),
      );
    }
  });

  it("brings nothing back once restored", async () => {
    const { legalEntityId, secondId } = await archivable("BG");
    await data.archiveLegalEntity(legalEntityId);

    await data.restoreLegalEntity(legalEntityId);

    expect(await schedulesOf(secondId)).toEqual({});
    expect(
      (await changesOf(secondId, "2027-01-01")).map(({ kind }) => kind),
    ).toEqual(["discarded", "generated"]);
  });
});

/** Waits until `count` of this database's connections wait on a lock. */
async function waitingOnLocks(count: number) {
  await expect
    .poll(async () => {
      const { rows } = await sql<{ waiting: number }>`
        select count(distinct pid)::int as waiting from pg_locks
        where not granted and pid in (
          select pid from pg_stat_activity where datname = current_database()
        )`.execute(owner);
      return rows[0]!.waiting;
    })
    .toBe(count);
}

/**
 * Runs `archive`, then `write`, while the Pay group's row is held, so the
 * write waits behind the archive for the row: their results.
 */
async function behindAnArchive<A, W>(
  payGroupId: string,
  archive: () => Promise<A>,
  write: () => Promise<W>,
) {
  let archiving: Promise<A> | undefined;
  let writing: Promise<W> | undefined;
  await owner.transaction().execute(async (trx) => {
    await trx
      .selectFrom("payGroups")
      .select("id")
      .where("id", "=", payGroupId)
      .forUpdate()
      .execute();
    archiving = archive();
    await waitingOnLocks(1);
    writing = write();
    await waitingOnLocks(2);
  });
  return { archived: await archiving!, written: await writing! };
}

describe("a write waiting on an archive", () => {
  it("is refused once the Pay group is Archived", async () => {
    const { legalEntityId, payGroupId } = await archivable("HR");
    const drafts = (await data.listSchedules(payGroupId)).flatMap(
      ({ draft }) => (draft ? [draft.id] : []),
    );

    const generated = await behindAnArchive(
      payGroupId,
      () => data.archivePayGroup(legalEntityId, payGroupId),
      () => data.generateSchedules(regularCycleOf(payGroupId), range),
    );
    expect(generated.written).toEqual({
      ok: false,
      failure: "payGroupArchived",
    });

    await data.restorePayGroup(legalEntityId, payGroupId);
    const approved = await behindAnArchive(
      payGroupId,
      () => data.archivePayGroup(legalEntityId, payGroupId),
      () => data.approveSchedules(payGroupId, drafts),
    );
    expect(approved.written).toEqual({
      ok: false,
      failure: "payGroupArchived",
    });
  });

  it("is refused once the Legal Entity is Archived", async () => {
    const { legalEntityId, secondId } = await archivable("SI");
    const drafts = (await data.listSchedules(secondId)).flatMap(({ draft }) =>
      draft ? [draft.id] : [],
    );

    const approved = await behindAnArchive(
      secondId,
      () => data.archiveLegalEntity(legalEntityId),
      () => data.approveSchedules(secondId, drafts),
    );
    expect(approved.written).toEqual({
      ok: false,
      failure: "legalEntityArchived",
    });

    await data.restoreLegalEntity(legalEntityId);
    const generated = await behindAnArchive(
      secondId,
      () => data.archiveLegalEntity(legalEntityId),
      () => data.generateSchedules(regularCycleOf(secondId), range),
    );
    expect(generated.written).toEqual({
      ok: false,
      failure: "legalEntityArchived",
    });
    expect(await schedulesOf(secondId)).toEqual({});
  });
});
