import type { Viewable } from "@poc/fga";
import { notFound, recordId, refuse, type ToolRefusal } from "@poc/tools";
import { z } from "zod";

import {
  type LegalEntityView,
  legalEntityViewAs,
  legalEntityViewOf,
} from "../data/legal-entity-access.server.ts";
import type { PaidBy } from "../data/workers.server.ts";
import type { EntitiesToolContext } from "./context.server.ts";

/**
 * What `find_paid_workers` and `find_pay_dates` are asked by: exactly one
 * of an Account, a Legal Entity or a Pay group, each by its id (a Zod
 * shape to spread).
 */
export const paidByFields = {
  account: recordId
    .optional()
    .describe("An Account's id, from Account's find_accounts."),
  legalEntity: recordId
    .optional()
    .describe("A Legal Entity's id, from find_legal_entities."),
  payGroup: recordId
    .optional()
    .describe("A Pay group's id, from get_legal_entity."),
};

type PaidByInput = z.infer<z.ZodObject<typeof paidByFields>>;

/**
 * Whom a Tool was asked by, once its User is known to see them, with the
 * Accounts whose Legal Entities they may view (`all` for an
 * Administrator), and, of a Legal Entity or a Pay group, how they see it.
 */
export type PaidByView = { viewable: Viewable } & (
  | Extract<PaidBy, { by: "account" }>
  | (Exclude<PaidBy, { by: "account" }> & { view: LegalEntityView })
);

/**
 * Whom `input` asks by, as `asker`'s User sees them, or the refusal to
 * answer: for anything but exactly one of the three; for an Account that
 * isn't one whose Legal Entities they may view; for a Legal Entity its
 * page, and for a Pay group its Schedules, wouldn't open for them (ADRs
 * 0062, 0064 and 0110). One they may not see answers as one that doesn't exist.
 */
export async function paidByAs(
  { account, legalEntity, payGroup }: PaidByInput,
  { entities, asker }: EntitiesToolContext,
): Promise<PaidByView | ToolRefusal> {
  if ([account, legalEntity, payGroup].filter(Boolean).length !== 1) {
    return refuse(
      "Give exactly one of `account`, `legalEntity` or `payGroup`, as an id.",
    );
  }
  const viewable = await entities.viewableAccounts(asker);
  if (account !== undefined) {
    const accounts = await entities.listAccounts(viewable);
    return accounts.some(({ id }) => id === account)
      ? { by: "account", accountId: account, viewable }
      : notFound("Account");
  }
  if (legalEntity !== undefined) {
    const found = await entities.findLegalEntity(legalEntity);
    const view = found && (await legalEntityViewOf(entities, asker, found));
    return view
      ? { by: "legalEntity", legalEntityId: found.id, view, viewable }
      : notFound("Legal Entity");
  }
  const found = await entities.findSchedulePayGroup(payGroup);
  const view =
    found &&
    (await legalEntityViewAs(entities, asker, found.legalEntity.accountId, {
      by: "payGroup",
      payGroupId: found.payGroup.id,
    }));
  return view
    ? { by: "payGroup", payGroupId: found.payGroup.id, view, viewable }
    : notFound("Pay group");
}

/**
 * The Accounts whose Workers a User asking `paidBy` sees there: as its
 * Employer of record's Accounts, only theirs, else those whose Legal
 * Entities they may view, as a Legal Entity's Workers tab lists them. Or
 * the refusal, for a Payroll provider's member who sees it only as one, as
 * that tab is Not permitted them: they never see Workers (ADR 0110).
 */
export function workersSeenIn(paidBy: PaidByView): Viewable | ToolRefusal {
  if (paidBy.by === "account" || paidBy.view.whole) return paidBy.viewable;
  return paidBy.view.accounts.length > 0
    ? paidBy.view.accounts
    : refuse(
        `The User can see this ${paidBy.by === "legalEntity" ? "Legal Entity" : "Pay group"} as a member of its Payroll provider, but may not see its Workers or how many it pays.`,
      );
}
