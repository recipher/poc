import type { Viewable } from "@poc/fga";
import { notFound, recordId, refuse, type ToolRefusal } from "@poc/tools";
import { z } from "zod";

import {
  type LegalEntityView,
  legalEntityViewAs,
  legalEntityViewOf,
  paidWorkersSeenAs,
} from "../data/legal-entity-access.server.ts";
import type { PaidBy } from "../data/workers.server.ts";
import type { EntitiesToolContext } from "./context.server.ts";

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

export type PaidByView = { viewable: Viewable } & (
  | Extract<PaidBy, { by: "account" }>
  | (Exclude<PaidBy, { by: "account" }> & {
      view: LegalEntityView;
      belongsTo: string | null;
    })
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
      ? {
          by: "legalEntity",
          legalEntityId: found.id,
          belongsTo: found.belongsTo?.id ?? null,
          view,
          viewable,
        }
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
    ? {
        by: "payGroup",
        payGroupId: found.payGroup.id,
        belongsTo: found.legalEntity.accountId,
        view,
        viewable,
      }
    : notFound("Pay group");
}

/**
 * The Accounts whose Workers a User asking `paidBy` sees there, as a Legal
 * Entity's Workers tab lists them. Or the refusal, for whoever that tab is
 * Not permitted: a Payroll provider's member (ADR 0110) or an Account team
 * member (ADR 0123), who sees what pays them but never the Workers.
 */
export async function workersSeenIn(
  paidBy: PaidByView,
  { entities, asker }: EntitiesToolContext,
): Promise<Viewable | ToolRefusal> {
  const [view, accountId] =
    paidBy.by === "account"
      ? [
          { whole: true, manages: false, byAccount: true } as const,
          paidBy.accountId,
        ]
      : [paidBy.view, paidBy.belongsTo];
  const seen = await paidWorkersSeenAs(entities, asker, view, accountId);
  if (seen !== undefined) return seen;
  const as =
    !view.whole && view.payrollProviders.length > 0
      ? " as a member of its Payroll provider"
      : "";
  return refuse(
    `The User can see this ${names[paidBy.by]}${as}, but may not see its Workers or how many it pays.`,
  );
}

const names = {
  account: "Account",
  legalEntity: "Legal Entity",
  payGroup: "Pay group",
};
