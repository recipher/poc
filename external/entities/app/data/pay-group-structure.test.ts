// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import { addMilestoneSet } from "../test/milestone-sets.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import {
  addSchedulablePayGroup,
  funding,
  holdCountryYears,
} from "../test/schedules.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { PayGroupInput } from "./pay-group-input.server.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The cases add Legal Entities, generate their Schedules, approve some and
// edit their Pay groups, so they get their own database. Each uses a
// Country of its own, with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** Today: Friday 11 December 2026, so Dec 2026 is the first period. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * A Monthly Pay group in `country`, with Drafts for Dec 2026 and Jan 2027,
 * and, if `live`, Dec 2026 approved.
 */
async function payGroupWithSchedules(
  country: "GR" | "HU" | "RO" | "SI",
  live: boolean,
) {
  const added = await addSchedulablePayGroup(owner, data, country);
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  await data.generateSchedules(regularCycleOf(added.payGroupId), {
    from: "2026-12-01",
    to: "2027-01-01",
  });
  if (live) {
    const [december] = await data.listSchedules(added.payGroupId);
    await data.approveSchedules(added.payGroupId, [december!.draft!.id]);
  }
  return added;
}

/** The Pay group as its form would save it, from `changes`. */
const inputOf = (
  milestoneSetId: string,
  changes: Partial<PayGroupInput>,
): PayGroupInput => ({ ...monthlyPayGroup, milestoneSetId, ...changes });

const weekly: Partial<PayGroupInput> = {
  frequency: "weekly",
  periodStart: "2026-12-07",
  rule: { kind: "days-after-end", days: 5 },
  milestoneSetId: null,
};

describe("editPayGroup, once the Pay group has Schedules", () => {
  it("refuses a new Pay frequency or Period start once any is Live", async () => {
    const { legalEntityId, payGroupId, milestoneSetId } =
      await payGroupWithSchedules("GR", true);

    const edited = await data.editPayGroup(
      legalEntityId,
      payGroupId,
      inputOf(milestoneSetId, weekly),
    );

    expect(edited).toEqual({ ok: false, failure: "structureFixed" });
    const [payGroup] = await data.listPayGroups(legalEntityId);
    expect(payGroup!.frequency).toBe("monthly");
  });

  it("keeps the Pay date rule editable with Live Schedules, leaving them and the Drafts be", async () => {
    const { legalEntityId, payGroupId, milestoneSetId } =
      await payGroupWithSchedules("HU", true);

    const edited = await data.editPayGroup(
      legalEntityId,
      payGroupId,
      inputOf(milestoneSetId, { rule: { kind: "days-before-end", days: 2 } }),
    );

    expect(edited.ok).toBe(true);
    const [december, january] = await data.listSchedules(payGroupId);
    expect(december!.versions.map(({ state }) => state)).toEqual(["live"]);
    expect(january!.draft).toBeDefined();
  });

  it("discards every Draft with a new Pay frequency, each with a `discarded` Change, when none is Live", async () => {
    const { legalEntityId, payGroupId, milestoneSetId } =
      await payGroupWithSchedules("RO", false);

    const edited = await data.editPayGroup(
      legalEntityId,
      payGroupId,
      inputOf(milestoneSetId, weekly),
    );

    expect(edited.ok).toBe(true);
    expect(await data.listSchedules(payGroupId)).toEqual([]);
    for (const first of ["2026-12-01", "2027-01-01"]) {
      const { changes } = await readHistory(db, {
        record: "schedule",
        id: `${payGroupId}/${first}`,
      });
      expect(changes[0]).toMatchObject({
        kind: "discarded",
        by: alice,
        reason: "Pay frequency or period start changed",
        after: {},
      });
    }
  });

  it("discards every Draft with a new Period start", async () => {
    const { legalEntityId, payGroupId } = await payGroupWithSchedules(
      "SI",
      false,
    );
    const weeklyInput = inputOf("", {
      ...weekly,
      milestoneSetId: await addMilestoneSet(owner, {
        name: `Set ${newId()}`,
        frequency: "weekly",
        milestones: [funding, payDateMilestone],
      }),
    });
    await data.editPayGroup(legalEntityId, payGroupId, weeklyInput);
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-07",
      to: "2026-12-14",
    });
    expect(await data.listSchedules(payGroupId)).toHaveLength(2);

    await data.editPayGroup(legalEntityId, payGroupId, {
      ...weeklyInput,
      periodStart: "2026-12-08",
    });

    expect(await data.listSchedules(payGroupId)).toEqual([]);
  });
});
