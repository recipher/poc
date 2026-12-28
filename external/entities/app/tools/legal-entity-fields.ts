import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import type { LegalEntity } from "../data/legal-entities.server.ts";
import {
  accountLegalEntitiesLink,
  legalEntityLink,
  payGroupLink,
} from "../lib/pages.ts";

/**
 * What every Tool returns of a Legal Entity: what its page's header shows
 * whoever may view it, and nothing of Entities' setup, so no Payroll
 * provider and no Operations team.
 */
export const legalEntityFields = {
  id: z.string(),
  legalName: z.string(),
  country: z.enum(countries),
  region: z.string().nullable(),
  registrationNumber: z.string().nullable(),
  archived: z.boolean(),
  account: z
    .object({ id: z.string(), name: z.string(), link: z.string().optional() })
    .nullable(),
  link: z.string(),
};

/**
 * A Legal Entity as {@link legalEntityFields} declare it, for a User who
 * may view it, so may open its page, and its Account's Legal Entities tab,
 * where its page links whom it belongs to. `account` is `null` for an
 * Internal one, and has a link only should it be `accountLinked`: for a
 * User who sees the Account's Legal Entities, whom the FGA model lets view
 * the Account, which `@poc/fga`'s model test holds it to, and not for a
 * Payroll provider's member, whom it doesn't (ADR 0110).
 */
export function legalEntityFieldsOf(
  legalEntity: LegalEntity,
  { accountLinked }: { accountLinked: boolean },
) {
  const { belongsTo } = legalEntity;
  return {
    id: legalEntity.id,
    legalName: legalEntity.legalName,
    country: legalEntity.country,
    region: legalEntity.region,
    registrationNumber: legalEntity.registrationNumber,
    archived: legalEntity.archived,
    account: belongsTo && {
      id: belongsTo.id,
      name: belongsTo.name,
      ...(accountLinked && { link: accountLegalEntitiesLink(belongsTo.id) }),
    },
    link: legalEntityLink(legalEntity.id),
  };
}

/**
 * A Pay group and its Legal Entity, as `find_paid_workers` and
 * `find_pay_dates` name what a row is paid through: each with its link,
 * since whoever sees the row may open the Pay group's Schedules and the
 * Legal Entity's page, an Employer of record's too.
 */
export const paidThroughFields = {
  payGroup: z.object({ id: z.string(), name: z.string(), link: z.string() }),
  legalEntity: z.object({
    id: z.string(),
    legalName: z.string(),
    link: z.string(),
  }),
};

/** A row's Pay group and Legal Entity as {@link paidThroughFields}. */
export const paidThroughFieldsOf = (
  payGroup: { id: string; name: string },
  legalEntity: { id: string; legalName: string },
) => ({
  payGroup: {
    id: payGroup.id,
    name: payGroup.name,
    link: payGroupLink(payGroup.id),
  },
  legalEntity: {
    id: legalEntity.id,
    legalName: legalEntity.legalName,
    link: legalEntityLink(legalEntity.id),
  },
});
