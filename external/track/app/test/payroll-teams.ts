import { canManageLegalEntities, canViewLegalEntities } from "@poc/fga";
import type { Grants } from "@poc/fga/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "./data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  workerEvent,
  workerRecord,
} from "./events.ts";

/** What FGA grants a member of the Payroll teams `ids` (ADR 0127). */
export const memberOf = (...ids: string[]): Grants =>
  Object.fromEntries(
    ids.map((id) => [`operations_team:${id}`, [canManageLegalEntities]]),
  );

/** What FGA grants an Account Owner or Payroll manager of `ids`. */
export const viewerOf = (...ids: string[]): Grants =>
  Object.fromEntries(
    ids.map((id) => [`account:${id}`, ["can_view", canViewLegalEntities]]),
  );

/**
 * Two Payroll teams. Ours operates Acme's Legal Entity and an Internal one
 * that pays a Worker of Employed; theirs operates Cobalt's; and no team
 * operates Solo's. Each has one Pay run, whose first Milestone is Completed
 * and second Blocked, with a Note, and which a later Schedule version
 * superseded.
 */
export async function twoPayrollTeams(db: Kysely<DB>) {
  const administrator = trackDataOf(db);

  async function aTeam(name: string) {
    const team = operationsTeamRecord({ name });
    await receive(db, operationsTeamEvent("Operations team added", team));
    return team.id;
  }

  async function anAccount(name: string) {
    const account = accountRecord({ name });
    await receive(db, accountEvent("Account added", account));
    return account.id;
  }

  async function aPayRun(
    name: string,
    accountId: string | null,
    operationsTeamId: string | null,
  ) {
    const legalEntity = legalEntityRecord({
      legalName: `${name} Ltd`,
      accountId,
      operationsTeamId,
    });
    await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
    const payGroup = payGroupRecord({
      legalEntityId: legalEntity.id,
      name: `${name} monthly`,
    });
    await receive(db, payGroupEvent("Pay group added", payGroup));
    const schedule = scheduleRecord({ payGroupId: payGroup.id });
    await receive(db, scheduleEvent(schedule));
    const [listed] = await administrator.listPayRuns({
      payGroupId: payGroup.id,
    });
    const id = listed!.id;
    const [first, second] = (await administrator.readPayRun(id))!.milestones;
    await administrator.moveMilestone(id, first!.id, { state: "completed" });
    await administrator.moveMilestone(id, second!.id, {
      state: "blocked",
      reason: `${name} waits on the bank`,
    });
    await administrator.addPayRunNote(id, { text: `${name} was called` });
    const latest = scheduleRecord({
      payGroupId: payGroup.id,
      number: 2,
      supersededScheduleId: schedule.id,
    });
    await receive(db, scheduleEvent(latest));
    /** Gives the Legal Entity to another team, or to none. */
    let version = legalEntity.version;
    const giveTo = (team: string | null) =>
      receive(
        db,
        legalEntityEvent("Legal Entity changed", {
          ...legalEntity,
          operationsTeamId: team,
          version: ++version,
        }),
      );
    return {
      id,
      accountId,
      legalEntityId: legalEntity.id,
      payGroupId: payGroup.id,
      scheduleId: latest.id,
      giveTo,
    };
  }

  const ours = await aTeam("Our team");
  const theirs = await aTeam("Their team");
  const employed = await anAccount("Employed");
  const acme = await aPayRun("Acme", await anAccount("Acme"), ours);
  const internal = await aPayRun("Internal", null, ours);
  const cobalt = await aPayRun("Cobalt", await anAccount("Cobalt"), theirs);
  const solo = await aPayRun("Solo", await anAccount("Solo"), null);
  await receive(
    db,
    workerEvent(
      "Worker added",
      workerRecord({ accountId: employed, payGroupId: internal.payGroupId }),
    ),
  );
  return {
    administrator,
    ours,
    theirs,
    employed,
    acme,
    internal,
    cobalt,
    solo,
  };
}
