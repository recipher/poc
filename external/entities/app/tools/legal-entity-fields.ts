import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import type { LegalEntity } from "../data/legal-entities.server.ts";
import { accountLegalEntitiesLink, legalEntityLink } from "../lib/pages.ts";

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
    .object({ id: z.string(), name: z.string(), link: z.string() })
    .nullable(),
  link: z.string(),
};

/**
 * A Legal Entity as {@link legalEntityFields} declare it, for a User who
 * may view it, so may open its page, and its Account's Legal Entities tab,
 * where its page links whom it belongs to. `account` is `null` for an
 * Internal one. The Account's link is given unasked: the FGA model lets
 * everyone who sees an Account's Legal Entities view the Account, which
 * `@poc/fga`'s model test holds it to.
 */
export function legalEntityFieldsOf(legalEntity: LegalEntity) {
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
      link: accountLegalEntitiesLink(belongsTo.id),
    },
    link: legalEntityLink(legalEntity.id),
  };
}
