import type { Grants } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { newId } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { EntitiesData } from "../data/legal-entities.server.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import {
  offCycleKeyOf,
  regularCycleOf,
  type CycleKey,
} from "../lib/schedules/schedule-keys.ts";
import { addMilestoneSet } from "./milestone-sets.ts";
import { monthlyPayGroup } from "./pay-groups.ts";
import {
  addAccountPayGroup,
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "./schedules.ts";
import { workerFixtures } from "./workers.ts";

/** What FGA grants a member of the Payroll providers `ids` (ADR 0110). */
export const memberOf = (...ids: string[]): Grants => ({
  "app:entities": ["can_view", "can_use_tools"],
  ...Object.fromEntries(
    ids.map((id) => [
      `payroll_provider:${id}`,
      ["can_view", "can_exchange_files", "can_view_legal_entities"],
    ]),
  ),
});

/**
 * What nothing a member of `ours` alone is given may say, of
 * `twoPayrollProviders`' records, as JSON.
 */
export const secrets =
  /Rival|Ada Lovelace|Alice|Secret|Milestone set|milestoneSet":[{"]|Bonus set|payrollProvider":\{|updatedBy|overseas|superseded|"draft":\{/i;

/**
 * Two Payroll providers, `ours` and `rival`, and what they run, all in
 * `country`, today being 11 December 2026:
 *
 * - `own`, an Account's Legal Entity that names ours, with its Pay group
 *   `monthly`, which follows it, `rivals`, which names rival, and `old`,
 *   Archived, which follows it. `monthly` pays Ada Lovelace. Its December
 *   is Live at version 2, over a Superseded one, its January a Draft, and
 *   its Milestone set has gained a "Secret step" since. It has a
 *   Supplementary cycle, `Bonus`, with a Live Schedule and a Draft, and an
 *   Off-cycle, `Retention`, Live, and `Unapproved`, a Draft alone.
 * - `partly`, another Account's, which names rival, as does its Pay group
 *   `rivalMonthly` by following it, with `ourMonthly`, which names ours.
 * - `elsewhere`, an Internal one, with its Pay group `elsewhereMonthly`,
 *   which rival runs.
 *
 * Both providers have an Overseas basis, its reference and note secret.
 */
export async function twoPayrollProviders(
  db: Kysely<DB>,
  owner: Kysely<DB>,
  data: EntitiesData,
  country: Country,
) {
  await holdCountryYears(owner, country, {
    2026: { "Staff Day": "2026-12-31" },
    2027: {},
  });
  const own = await addAccountPayGroup(owner, data, country);
  const partly = await addAccountPayGroup(owner, data, country);
  const elsewhere = await addSchedulablePayGroup(owner, data, country);
  const ours = own.payrollProviderId;
  const rival = partly.payrollProviderId;
  await owner
    .updateTable("payrollProviders")
    .set({ name: `Rival ${rival}` })
    .where("id", "=", rival)
    .execute();
  await owner
    .updateTable("legalEntities")
    .set({ payrollProviderId: rival })
    .where("id", "=", elsewhere.legalEntityId)
    .execute();

  /** Adds a Pay group named `name`, naming `payrollProviderId`, if given. */
  async function payGroup(
    legalEntityId: string,
    name: string,
    payrollProviderId: string | null,
    milestoneSetId: string,
  ) {
    const added = await data.addPayGroup(legalEntityId, {
      ...monthlyPayGroup,
      name,
      payrollProviderId,
      milestoneSetId,
    });
    if (!added.ok) throw new Error(added.failure);
    return added.value.id;
  }
  const rivals = await payGroup(
    own.legalEntityId,
    "Rival's own",
    rival,
    own.milestoneSetId,
  );
  const old = await payGroup(
    own.legalEntityId,
    "Old monthly",
    null,
    own.milestoneSetId,
  );
  const archived = await data.archivePayGroup(own.legalEntityId, old);
  if (!archived.ok) throw new Error(archived.failure);
  const ourMonthly = await payGroup(
    partly.legalEntityId,
    "Ours alone",
    ours,
    partly.milestoneSetId,
  );
  await owner
    .updateTable("payGroups")
    .set({ name: "Rival monthly" })
    .where("id", "in", [partly.payGroupId, elsewhere.payGroupId])
    .execute();

  /** Generates `cycle`'s Schedules from `from` to `to`, approving `approve`. */
  async function schedule(
    cycle: CycleKey,
    { from, to, approve }: { from: string; to: string; approve: string },
  ) {
    const generated = await data.generateSchedules(cycle, { from, to });
    if (!generated.ok) throw new Error(generated.failure);
    const drafts = (await data.listCycleSchedules(cycle)).flatMap(
      ({ first, draft }) => (draft && first <= approve ? [draft.id] : []),
    );
    const approved = await data.approveSchedules(cycle.payGroupId, drafts);
    if (!approved.ok) throw new Error(approved.failure);
  }
  const december = {
    from: "2026-12-01",
    to: "2026-12-01",
    approve: "2026-12-01",
  };
  /** Saves `own`'s Milestone set with `before` in front of its Pay date. */
  async function saveSet(...before: (typeof funding)[]) {
    const saved = await data.saveMilestoneSet(own.milestoneSetId, {
      name: (await data.findMilestoneSet(own.milestoneSetId))!.name,
      milestones: [...before, payDateMilestone],
    });
    if (!saved.ok) throw new Error(saved.failure);
  }
  const accountFunding = { ...funding, account: true, payrollProvider: false };
  const regular = regularCycleOf(own.payGroupId);
  await schedule(regular, december);
  await saveSet({ ...accountFunding, days: 3 });
  await schedule(regular, { ...december, to: "2027-01-01" });
  await saveSet(
    { ...accountFunding, days: 4, name: "Secret step" },
    { ...accountFunding, days: 3 },
  );
  for (const id of [rivals, ourMonthly, partly.payGroupId]) {
    await schedule(regularCycleOf(id), december);
  }
  await schedule(regularCycleOf(elsewhere.payGroupId), december);

  const bonusSetId = await addMilestoneSet(owner, {
    name: `Bonus set ${newId()}`,
    frequency: "quarterly",
    kind: "external",
    milestones: [accountFunding, payDateMilestone],
  });
  const { cycle, cycleId } = await addSupplementaryCycle(owner, data, own, {
    name: "Bonus",
    milestoneSetId: bonusSetId,
  });
  await schedule(cycle, {
    from: "2026-10-01",
    to: "2027-01-01",
    approve: "2026-10-01",
  });
  const { cycleId: rivalCycleId } = await addSupplementaryCycle(
    owner,
    data,
    { legalEntityId: own.legalEntityId, payGroupId: rivals },
    { name: "Rival bonus", milestoneSetId: bonusSetId },
  );
  for (const [name, approve] of [
    ["Retention", true],
    ["Unapproved", false],
  ] as const) {
    const added = await data.addOffCycle(own.payGroupId, {
      name,
      payDate: "2027-01-15",
      milestoneSetId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    if (!approve) continue;
    const { draft } = await data.listOffCycleSchedules(
      offCycleKeyOf(own.payGroupId, added.value.offCycle.id),
    );
    const approved = await data.approveSchedules(own.payGroupId, [draft!.id]);
    if (!approved.ok) throw new Error(approved.failure);
  }

  for (const id of [ours, rival]) {
    await owner
      .updateTable("payrollProviders")
      .set({ country: "DE" })
      .where("id", "=", id)
      .execute();
    const recorded = await data.recordOverseasBasis(id, {
      kind: "idta",
      reference: "Secret reference",
      note: "Secret note",
      country: "DE",
      reviewDate: "2027-06-01",
    });
    if (!recorded.ok) throw new Error(recorded.failure);
  }

  const { addWorker } = workerFixtures(db, owner);
  const ada = await addWorker("Ada Lovelace", {
    payGroupId: own.payGroupId,
    accountId: own.accountId,
  });
  /** The legal name of the Legal Entity `id`, with a tag to search by. */
  const named = async (id: string, name: string) => {
    const legalName = `${name} ${newId()}`;
    await owner
      .updateTable("legalEntities")
      .set({ legalName, registrationNumber: `R${id}` })
      .where("id", "=", id)
      .execute();
    return legalName;
  };
  return {
    ours,
    rival,
    account: own.accountId,
    ada,
    own: own.legalEntityId,
    ownName: await named(own.legalEntityId, "Own"),
    monthly: own.payGroupId,
    rivals,
    old,
    bonus: cycleId,
    rivalBonus: rivalCycleId,
    partly: partly.legalEntityId,
    partlyName: await named(partly.legalEntityId, "Partly"),
    ourMonthly,
    rivalMonthly: partly.payGroupId,
    elsewhere: elsewhere.legalEntityId,
    elsewhereName: await named(elsewhere.legalEntityId, "Rival elsewhere"),
    elsewhereMonthly: elsewhere.payGroupId,
  };
}
