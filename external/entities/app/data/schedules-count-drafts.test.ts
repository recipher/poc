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
