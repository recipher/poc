// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher, PublishError } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import { seededLegalEntities } from "../../db/seeded-legal-entities.ts";
import { seededPayGroups } from "../../db/seeded-pay-groups.ts";
import type { DB } from "../../db/types.ts";
import { announceEntities, announceOptionsOf } from "./announce.server.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// Its own database, so the Legal Entities, Pay groups, Working weeks and
// versions here are the only ones.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const system = { id: "system", name: "System", email: "" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

const recipherLtd = seededLegalEntities.find(
  ({ legalName }) => legalName === "Recipher Ltd",
)!;
const harbour = seededLegalEntities.find(({ legalName }) =>
  legalName.startsWith("Harbour Property Group Portugal"),
)!;
const recipherPayGroup = seededPayGroups.find(
  ({ legalEntityId }) => legalEntityId === recipherLtd.id,
)!;

/** The Working weeks the migration seeds, one per Country. */
const seededWorkingWeeks = 13;

/** The announced Events of `detailType`, by the id of what they carry. */
function announced(
  bus: ReturnType<typeof memoryPublisher<EntitiesEvent>>,
  detailType: EntitiesEvent["detailType"],
) {
  return bus.published.filter((event) => event.detailType === detailType);
}

/** How many rows `table` has. */
async function rowsOf(
  table:
    | "operationsTeams"
    | "payrollProviders"
    | "supplementaryCycles"
    | "offCycles",
) {
  return db.selectFrom(table).select(["id"]).execute();
}

/** The Live Schedules, by id, with their Pay dates as they landed. */
async function liveSchedules() {
  return db
    .selectFrom("schedules")
    .innerJoin("scheduleDates", "scheduleDates.scheduleId", "schedules.id")
    .select(["schedules.id", "scheduleDates.landed as payDate"])
    .where("schedules.state", "=", "live")
    .where("scheduleDates.side", "=", "pay-date")
    .execute();
}

/** The version the write that Archived a Pay group announced it at. */
function archivedVersion(
  writes: ReturnType<typeof memoryPublisher<EntitiesEvent>>,
) {
  const event = writes.published.find(
    ({ detailType }) => detailType === "Pay group archived",
  );
  if (!event || !("payGroup" in event.detail)) throw new Error("None");
  return event.detail.payGroup.version;
}

/** Everything `npm run announce` reads, as the database holds it now. */
async function everything() {
  return (
    seededLegalEntities.length +
    seededPayGroups.length +
    seededWorkingWeeks +
    (await rowsOf("operationsTeams")).length +
    (await rowsOf("payrollProviders")).length +
    (await rowsOf("supplementaryCycles")).length +
    (await rowsOf("offCycles")).length +
    (await liveSchedules()).length
  );
}

describe("npm run announce", () => {
  it("puts one Legal Entity announced per Legal Entity and one Pay group announced per Pay group on the Bus, Archived ones included, whole and at its current version", async () => {
    const writes = memoryPublisher<EntitiesEvent>();
    const data = createEntitiesData(db, alice, writes);
    const archived = await data.archiveLegalEntity(harbour.id);
    if (!archived.ok) throw new Error("Couldn't Archive");
    const archivedPayGroup = await data.archivePayGroup(
      recipherLtd.id,
      recipherPayGroup.id,
    );
    if (!archivedPayGroup.ok) throw new Error("Couldn't Archive");
    const bus = memoryPublisher<EntitiesEvent>();

    const count = await announceEntities(db, bus);

    const legalEntities = announced(bus, "Legal Entity announced");
    const payGroups = announced(bus, "Pay group announced");
    expect(count).toBe(await everything());
    expect(bus.published).toHaveLength(count);
    expect(bus.published.every(({ source }) => source === "poc.entities")).toBe(
      true,
    );
    expect(
      new Set(
        legalEntities.map(({ detail }) =>
          "legalEntity" in detail ? detail.legalEntity.id : undefined,
        ),
      ),
    ).toEqual(new Set(seededLegalEntities.map(({ id }) => id)));
    expect(
      new Set(
        payGroups.map(({ detail }) =>
          "payGroup" in detail ? detail.payGroup.id : undefined,
        ),
      ),
    ).toEqual(new Set(seededPayGroups.map(({ id }) => id)));

    expect(
      legalEntities.find(
        ({ detail }) =>
          "legalEntity" in detail && detail.legalEntity.id === recipherLtd.id,
      )!.detail,
    ).toEqual({
      id: ulid,
      by: system,
      legalEntity: {
        id: recipherLtd.id,
        legalName: "Recipher Ltd",
        country: "GB",
        region: null,
        registrationNumber: recipherLtd.registrationNumber,
        accountId: null,
        closures: [],
        workedHolidays: [],
        operationsTeamId: recipherLtd.operationsTeamId,
        payrollProviderId: recipherLtd.payrollProviderId,
        archived: false,
        version: 1,
        updatedAt: iso,
        updatedBy: expect.objectContaining({ id: expect.any(String) }),
      },
    });
    expect(
      legalEntities.find(
        ({ detail }) =>
          "legalEntity" in detail && detail.legalEntity.id === harbour.id,
      )!.detail,
    ).toMatchObject({
      legalEntity: { archived: true, version: 2, updatedBy: alice },
    });
    expect(
      payGroups.find(
        ({ detail }) =>
          "payGroup" in detail && detail.payGroup.id === recipherPayGroup.id,
      )!.detail,
    ).toEqual({
      id: ulid,
      by: system,
      payGroup: {
        id: recipherPayGroup.id,
        name: recipherPayGroup.name,
        legalEntityId: recipherLtd.id,
        payrollProviderId: null,
        frequency: recipherPayGroup.frequency,
        archived: true,
        version: archivedVersion(writes),
        updatedAt: iso,
        updatedBy: alice,
      },
    });
  });

  it("puts one Working week announced per Working week on the Bus, removed ones included, whole and at its current version", async () => {
    const data = createEntitiesData(db, alice, memoryPublisher());
    const removed = await data.removeWorkingWeek("NP");
    if (!removed.ok) throw new Error("Couldn't remove");
    const bus = memoryPublisher<EntitiesEvent>();

    await announceEntities(db, bus);

    const workingWeeks = announced(bus, "Working week announced");
    const ids = await db.selectFrom("workingWeeks").select("id").execute();
    expect(workingWeeks).toHaveLength(seededWorkingWeeks);
    expect(
      new Set(
        workingWeeks.map(({ detail }) =>
          "workingWeek" in detail ? detail.workingWeek.id : undefined,
        ),
      ),
    ).toEqual(new Set(ids.map(({ id }) => id)));
    const workingWeekOf = (country: string) =>
      workingWeeks.find(
        ({ detail }) =>
          "workingWeek" in detail && detail.workingWeek.country === country,
      )!.detail;
    expect(workingWeekOf("IR")).toEqual({
      id: ulid,
      by: system,
      workingWeek: {
        id: expect.any(String),
        country: "IR",
        days: [1, 2, 3, 4, 6, 7],
        removed: false,
        version: 1,
        updatedAt: iso,
        updatedBy: system,
      },
    });
    expect(workingWeekOf("NP")).toMatchObject({
      workingWeek: {
        country: "NP",
        days: [1, 2, 3, 4, 5],
        removed: true,
        version: 2,
        updatedBy: alice,
      },
    });
  });

  it("announces them again, unchanged but each with a new Event id, when run again, so the Copies change nothing", async () => {
    const first = memoryPublisher<EntitiesEvent>();
    const second = memoryPublisher<EntitiesEvent>();

    await announceEntities(db, first);
    await announceEntities(db, second);

    const carried = (bus: typeof first) =>
      bus.published.map(({ detailType, detail }) => ({
        detailType,
        detail: { ...detail, id: "an Event id" },
      }));
    expect(carried(second)).toEqual(carried(first));
    const ids = [...first.published, ...second.published].map(
      ({ detail }) => detail.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("puts at most 10 on the Bus at a time, as PutEvents takes", async () => {
    const bus = memoryPublisher<EntitiesEvent>();

    await announceEntities(db, bus);

    const sizes = bus.batches.map((batch) => batch.length);
    expect(sizes.slice(0, -1).every((size) => size === 10)).toBe(true);
    expect(sizes.at(-1)).toBeGreaterThan(0);
    expect(sizes.at(-1)).toBeLessThanOrEqual(10);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(await everything());
  });

  it("goes on past a refused batch, then throws naming those it couldn't announce", async () => {
    const bus = memoryPublisher<EntitiesEvent>({
      refuses: ({ detail }) =>
        "legalEntity" in detail && detail.legalEntity.id === recipherLtd.id,
    });

    await expect(announceEntities(db, bus)).rejects.toThrow(PublishError);

    expect(bus.published).toHaveLength((await everything()) - 1);
  });

  it("writes nothing: no version, Change or outbox row", async () => {
    const snapshot = async () => ({
      legalEntities: await db
        .selectFrom("legalEntities")
        .select(["id", "version"])
        .orderBy("id")
        .execute(),
      payGroups: await db
        .selectFrom("payGroups")
        .select(["id", "version"])
        .orderBy("id")
        .execute(),
      workingWeeks: await db
        .selectFrom("workingWeeks")
        .select(["id", "version"])
        .orderBy("id")
        .execute(),
      history: await db
        .selectFrom("history")
        .select((eb) => eb.fn.countAll().as("n"))
        .executeTakeFirst(),
      outbox: await db
        .selectFrom("outbox")
        .select((eb) => eb.fn.countAll().as("n"))
        .executeTakeFirst(),
    });
    const before = await snapshot();

    await announceEntities(db, memoryPublisher<EntitiesEvent>());

    expect(await snapshot()).toEqual(before);
  });

  it("carries each Legal Entity's Closures and Worked Holidays, so a Copy behind on them is filled", async () => {
    const data = createEntitiesData(db, alice, memoryPublisher());
    const party = { party: "legalEntity", id: recipherLtd.id } as const;
    await data.addClosure(party, { date: "2027-12-31", name: null });
    await data.addClosure(party, { date: "2027-12-24", name: "Christmas Eve" });
    await data.addWorkedHoliday(party, "2027-12-28");
    const bus = memoryPublisher<EntitiesEvent>();

    await announceEntities(db, bus);

    const carried = (id: string) =>
      announced(bus, "Legal Entity announced").find(
        ({ detail }) => "legalEntity" in detail && detail.legalEntity.id === id,
      )!.detail;
    expect(carried(recipherLtd.id)).toMatchObject({
      legalEntity: {
        closures: [
          { date: "2027-12-24", name: "Christmas Eve" },
          { date: "2027-12-31", name: null },
        ],
        workedHolidays: [{ date: "2027-12-28" }],
      },
    });
    expect(carried(harbour.id)).toMatchObject({
      legalEntity: { closures: [], workedHolidays: [] },
    });
  });

  it("puts one announced per Operations team, Payroll provider, Supplementary cycle and Off-cycle on the Bus, Archived ones included, whole and at its current version", async () => {
    const data = createEntitiesData(db, alice, memoryPublisher(), {
      ownDomains: ["example.com"],
    });
    const team = await data.addOperationsTeam({
      name: `Team ${Date.now()}`,
      country: "GB",
      region: null,
    });
    if (!team.ok) throw new Error(team.failure);
    await data.addOperationsTeamMember(team.value.id, "pam@example.com");
    await data.archiveOperationsTeam(team.value.id);
    const bus = memoryPublisher<EntitiesEvent>();

    await announceEntities(db, bus);

    const idsOf = (detailType: EntitiesEvent["detailType"], key: string) =>
      new Set(
        announced(bus, detailType).map(
          ({ detail }) =>
            (detail as unknown as Record<string, { id: string }>)[key]!.id,
        ),
      );
    const idsIn = async (table: Parameters<typeof rowsOf>[0]) =>
      new Set((await rowsOf(table)).map(({ id }) => id));
    expect(idsOf("Operations team announced", "operationsTeam")).toEqual(
      await idsIn("operationsTeams"),
    );
    expect(idsOf("Payroll provider announced", "payrollProvider")).toEqual(
      await idsIn("payrollProviders"),
    );
    expect(
      idsOf("Supplementary cycle announced", "supplementaryCycle"),
    ).toEqual(await idsIn("supplementaryCycles"));
    expect(idsOf("Off-cycle announced", "offCycle")).toEqual(
      await idsIn("offCycles"),
    );
    expect((await idsIn("supplementaryCycles")).size).toBeGreaterThan(0);
    expect((await idsIn("offCycles")).size).toBeGreaterThan(0);
    expect(
      announced(bus, "Operations team announced").find(
        ({ detail }) =>
          "operationsTeam" in detail &&
          detail.operationsTeam.id === team.value.id,
      )!.detail,
    ).toEqual({
      id: ulid,
      by: system,
      operationsTeam: {
        id: team.value.id,
        name: team.value.name,
        country: "GB",
        region: null,
        members: [{ email: "pam@example.com" }],
        archived: true,
        version: 3,
        updatedAt: iso,
        updatedBy: alice,
      },
    });
  });

  it("puts one Schedule announced per Live Schedule on the Bus, by System, never a Draft or a Superseded one", async () => {
    const bus = memoryPublisher<EntitiesEvent>();

    await announceEntities(db, bus);

    const schedules = announced(bus, "Schedule announced").map(({ detail }) =>
      "schedule" in detail ? detail.schedule : undefined,
    );
    const live = await liveSchedules();
    expect(live.length).toBeGreaterThan(0);
    expect(new Set(schedules.map((schedule) => schedule!.id))).toEqual(
      new Set(live.map(({ id }) => id)),
    );
    expect(
      announced(bus, "Schedule announced").every(
        ({ detail }) => detail.by.id === system.id,
      ),
    ).toBe(true);
    // A later version names the Superseded one a version before it.
    const later = schedules.find((schedule) => schedule!.number > 1)!;
    expect(
      await db
        .selectFrom("schedules")
        .select(["state", "number", "payGroupId"])
        .where("id", "=", later.supersededScheduleId)
        .executeTakeFirst(),
    ).toEqual({
      state: "superseded",
      number: later.number - 1,
      payGroupId: later.payGroupId,
    });
  });

  it("puts only the Live Schedules paid on or after `schedulesFrom` on the Bus, and every other record still", async () => {
    const live = (await liveSchedules()).sort((a, b) =>
      a.payDate < b.payDate ? -1 : 1,
    );
    const from = live[Math.floor(live.length / 2)]!.payDate;
    const bus = memoryPublisher<EntitiesEvent>();

    const count = await announceEntities(db, bus, { schedulesFrom: from });

    const kept = live.filter(({ payDate }) => payDate >= from);
    expect(kept.length).toBeLessThan(live.length);
    expect(
      new Set(
        announced(bus, "Schedule announced").map(({ detail }) =>
          "schedule" in detail ? detail.schedule.id : undefined,
        ),
      ),
    ).toEqual(new Set(kept.map(({ id }) => id)));
    expect(count).toBe((await everything()) - (live.length - kept.length));
  });
});

describe("announceOptionsOf", () => {
  it("announces every Live Schedule when not given `--schedules-from`", () => {
    expect(announceOptionsOf([])).toEqual({});
  });

  it("takes `--schedules-from` as the first Pay date, in either form", () => {
    expect(announceOptionsOf(["--schedules-from", "2027-01-01"])).toEqual({
      schedulesFrom: "2027-01-01",
    });
    expect(announceOptionsOf(["--schedules-from=2027-02-28"])).toEqual({
      schedulesFrom: "2027-02-28",
    });
  });

  it("refuses a day that isn't one, or anything else", () => {
    expect(() => announceOptionsOf(["--schedules-from", "2027-02-30"])).toThrow(
      "--schedules-from takes a day, YYYY-MM-DD: not 2027-02-30",
    );
    expect(() => announceOptionsOf(["--schedules-from", "1 Jan"])).toThrow(
      "--schedules-from takes a day, YYYY-MM-DD: not 1 Jan",
    );
    expect(() => announceOptionsOf(["--schedules-from", "2027-13-45"])).toThrow(
      "--schedules-from takes a day, YYYY-MM-DD: not 2027-13-45",
    );
    expect(() => announceOptionsOf(["--everything"])).toThrow();
  });
});
