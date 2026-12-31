import {
  canManageLegalEntities,
  canViewLegalEntities,
  canViewPaidWorkers,
} from "@poc/fga";
import { newId } from "@poc/db";
import type { Grants } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { EntitiesData } from "../data/legal-entities.server.ts";
import { payDateMilestone } from "../lib/milestone-sets.ts";
import {
  offCycleKeyOf,
  regularCycleOf,
} from "../lib/schedules/schedule-keys.ts";
import { addMilestoneSet } from "./milestone-sets.ts";
import {
  addAccountPayGroup,
  addOperationsTeamIn,
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "./schedules.ts";
import { workerFixtures } from "./workers.ts";

/**
 * What FGA grants a member of the Payroll teams `ids`, once Entities gives
 * them the App (ADR 0127).
 */
export const teamMemberOf = (...ids: string[]): Grants => ({
  "app:entities": ["can_view", "can_use_tools"],
  ...Object.fromEntries(
    ids.map((id) => [
      `operations_team:${id}`,
      [
        "can_view",
        "can_exchange_files",
        "can_recall_files",
        canManageLegalEntities,
      ],
    ]),
  ),
});

/** What an Account's Owner or Payroll manager holds on it. */
export const payrollManagerOf = (accountId: string): Grants => ({
  [`account:${accountId}`]: [
    "can_view",
    canViewLegalEntities,
    canViewPaidWorkers,
  ],
});

/** Says a name is of what another team, or none, operates. */
export const others = /Rival/;

/**
 * Two Payroll teams, `ours` and `theirs`. Ours operates an Account's Legal
 * Entity, `own`, with a Live Schedule, a Draft, a Supplementary cycle, an
 * Off-cycle and a Worker; an Internal one; and an Archived one. Theirs
 * operates `rival`, set up the same, and nobody operates `adrift`.
 */
export async function twoPayrollTeams(
  db: Kysely<DB>,
  owner: Kysely<DB>,
  data: EntitiesData,
  country: Country,
) {
  await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
  const ours = await addOperationsTeamIn(data, country);
  const theirs = await addOperationsTeamIn(data, country);
  const { addWorker } = workerFixtures(db, owner);

  async function setUp<
    Added extends { legalEntityId: string; payGroupId: string },
  >(added: Added, name: string, operationsTeamId: string | null) {
    const legalName = `${name} ${newId()}`;
    await owner
      .updateTable("legalEntities")
      .set({
        legalName,
        operationsTeamId,
        registrationNumber: `R${added.legalEntityId}`,
      })
      .where("id", "=", added.legalEntityId)
      .execute();
    await owner
      .updateTable("payGroups")
      .set({ name: `${name} monthly` })
      .where("id", "=", added.payGroupId)
      .execute();
    return { ...added, id: added.legalEntityId, legalName };
  }

  async function schedule(payGroupId: string) {
    const cycle = regularCycleOf(payGroupId);
    const generated = await data.generateSchedules(cycle, {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    if (!generated.ok) throw new Error(generated.failure);
    const [december, january] = (await data.listCycleSchedules(cycle)).flatMap(
      ({ draft }) => (draft ? [draft.id] : []),
    );
    const approved = await data.approveSchedules(payGroupId, [december!]);
    if (!approved.ok) throw new Error(approved.failure);
    return january!;
  }

  async function furnish(
    legalEntity: { legalEntityId: string; payGroupId: string },
    name: string,
    accountId: string | null,
  ) {
    const { payGroupId } = legalEntity;
    const { cycleId } = await addSupplementaryCycle(owner, data, legalEntity, {
      name: `${name} bonus`,
      milestoneSetId: await addMilestoneSet(owner, {
        name: `${name} bonus set ${newId()}`,
        frequency: "quarterly",
        kind: "external",
        milestones: [
          { ...funding, account: true, payrollProvider: false },
          payDateMilestone,
        ],
      }),
    });
    const draft = await schedule(payGroupId);
    const offCycle = await data.addOffCycle(payGroupId, {
      name: `${name} one-off`,
      payDate: "2027-01-15",
      milestoneSetId: null,
    });
    if (!offCycle.ok) throw new Error(offCycle.failure);
    const offCycleId = offCycle.value.offCycle.id;
    const { draft: offCycleDraft } = await data.listOffCycleSchedules(
      offCycleKeyOf(payGroupId, offCycleId),
    );
    const worker = await addWorker(`${name} Worker`, { payGroupId, accountId });
    return {
      cycleId,
      draft,
      offCycleId,
      offCycleDraft: offCycleDraft!.id,
      worker,
    };
  }

  const ownAdded = await addAccountPayGroup(owner, data, country);
  const own = {
    ...(await setUp(ownAdded, "Our", ours)),
    ...(await furnish(ownAdded, "Our", ownAdded.accountId)),
    accountId: ownAdded.accountId,
  };
  const internal = await setUp(
    await addSchedulablePayGroup(owner, data, country),
    "Our internal",
    ours,
  );
  const archived = await setUp(
    await addSchedulablePayGroup(owner, data, country),
    "Our archived",
    ours,
  );
  const done = await data.archiveLegalEntity(archived.id);
  if (!done.ok) throw new Error(done.failure);

  const rivalAdded = await addAccountPayGroup(owner, data, country);
  const rival = {
    ...(await setUp(rivalAdded, "Rival", theirs)),
    ...(await furnish(rivalAdded, "Rival", rivalAdded.accountId)),
    accountId: rivalAdded.accountId,
  };
  const adrift = await setUp(
    await addSchedulablePayGroup(owner, data, country),
    "Rival adrift",
    null,
  );

  /** Gives a Legal Entity to another team, as an Administrator would. */
  async function giveTo(legalEntityId: string, operationsTeamId: string) {
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId })
      .where("id", "=", legalEntityId)
      .execute();
  }

  return { ours, theirs, own, internal, archived, rival, adrift, giveTo };
}
