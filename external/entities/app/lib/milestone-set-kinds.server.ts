import { sql } from "kysely";

import type { MilestoneSetKind } from "./milestone-sets.ts";
import { milestoneSetKindOf } from "./pay-group-milestone-sets.ts";

/**
 * `milestoneSetKindOf` in SQL, for the `legal_entities` row a query joins:
 * its kinds come from it, so the rule has one home.
 */
export const legalEntityMilestoneSetKind = sql<MilestoneSetKind>`case when legal_entities.account_id is null then ${sql.lit(milestoneSetKindOf(null))} else ${sql.lit(milestoneSetKindOf(""))} end`;
