// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys.ts";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
  listedDrafts,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// It counts every Draft there is, so it gets its own database, and counts
// from what the seed leaves in it.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<EntitiesEvent>());

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

it("counts every Pay group's Drafts, of every Cycle, and those Out of date, but no Live Schedule", async () => {
  const seeded = await data.countAllDrafts();

  // Two Pay groups: Drafts for Dec 2026 to Feb 2027 in one, Dec 2026 alone
  // in the other, with a Supplementary cycle's for its last quarter of 2026.
  const france = await addSchedulablePayGroup(owner, data, "FR");
  await holdCountryYears(owner, "FR", { 2026: {}, 2027: {} });
  await data.generateSchedules(regularCycleOf(france.payGroupId), {
    from: "2026-12-01",
    to: "2027-02-01",
  });
  const spain = await addSchedulablePayGroup(owner, data, "ES");
  await holdCountryYears(owner, "ES", { 2026: {}, 2027: {} });
  await data.generateSchedules(regularCycleOf(spain.payGroupId), {
    from: "2026-12-01",
    to: "2026-12-01",
  });
  const { cycle } = await addSupplementaryCycle(owner, data, spain);
  await data.generateSchedules(cycle, {
    from: "2026-10-01",
    to: "2026-10-01",
  });
  expect(await data.countAllDrafts()).toEqual({
    drafts: seeded.drafts + 5,
    outOfDate: seeded.outOfDate,
  });

  // January's Pay date in France is a Holiday now.
  await holdCountryYears(owner, "FR", { 2027: { Janvier: "2027-01-29" } }, 2);
  expect(await data.countAllDrafts()).toEqual({
    drafts: seeded.drafts + 5,
    outOfDate: seeded.outOfDate + 1,
  });

  // Approved, France's December is Live, and no longer a Draft.
  const [december] = await data.listSchedules(france.payGroupId);
  const approved = await data.approveSchedules(france.payGroupId, [
    december!.draft!.id,
  ]);
  expect(approved).toMatchObject({ ok: true });
  expect(await data.countAllDrafts()).toEqual({
    drafts: seeded.drafts + 4,
    outOfDate: seeded.outOfDate + 1,
  });
});

it("leaves out a Draft whose Pay period is wholly past, as the Schedules list does, but not from what Archiving would discard", async () => {
  // What the seed leaves on each of the days below.
  const lastDay = new Date("2026-12-31T23:00:00Z");
  const dayAfter = new Date("2027-01-01T00:00:00Z");
  const before = new Map<Date, number>();
  for (const day of [lastDay, dayAfter]) {
    vi.setSystemTime(day);
    before.set(day, (await data.countAllDrafts()).drafts);
  }
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  const { payGroupId, legalEntityId } = await addSchedulablePayGroup(
    owner,
    data,
    "IT",
  );
  await holdCountryYears(owner, "IT", { 2026: {}, 2027: {} });
  await data.generateSchedules(regularCycleOf(payGroupId), {
    from: "2026-12-01",
    to: "2027-01-01",
  });

  /** The Drafts counted on `day`: added for Home, and in the list. */
  const countedOn = async (day: Date) => {
    vi.setSystemTime(day);
    const { drafts } = await data.countAllDrafts();
    return {
      home: drafts - before.get(day)!,
      list: (await listedDrafts(owner, data, legalEntityId)).drafts,
    };
  };
  expect(await countedOn(lastDay)).toEqual({ home: 2, list: 2 });
  expect(await countedOn(dayAfter)).toEqual({ home: 1, list: 1 });
  expect(await data.countDrafts(legalEntityId)).toMatchObject({
    [payGroupId]: { drafts: 2 },
  });
});
