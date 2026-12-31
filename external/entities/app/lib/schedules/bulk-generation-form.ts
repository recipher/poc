// The generate form's choices that start a Bulk generation: what they are in
// its fields and address, and what the form shows for one.
import { data } from "react-router";

import type { ManagedTeams } from "../../data/legal-entity-access.server";
import type { EntitiesData } from "../../data/legal-entities.server";
import type { GeneratableLegalEntity } from "../../data/schedules.server";
import {
  schedulableMonths,
  type BulkGenerationScope,
  type Months,
} from "./bulk-generations";
import { payPeriodLabel, payPeriodsFromTo, todayInUtc } from "./pay-periods";

/** "All", as a field's value and in the address. No id is it, as each is a ULID. */
export const all = "all";

/** What a choice of all legal entities, pay groups or cycles covers, if it is one. */
export function bulkScopeIn(
  fields: URLSearchParams | FormData,
): BulkGenerationScope | undefined {
  const field = (name: string) => String(fields.get(name) ?? "");
  if (field("legalEntity") === all) return { kind: "all-legal-entities" };
  if (field("payGroup") === all) {
    return { kind: "legal-entity", legalEntityId: field("legalEntity") };
  }
  return field("cycle") === all
    ? { kind: "pay-group", payGroupId: field("payGroup") }
    : undefined;
}

/** The form for `scope`: `null` when it's of nothing the User may choose. */
export async function bulkFormOf(
  entities: EntitiesData,
  legalEntities: readonly GeneratableLegalEntity[],
  scope: BulkGenerationScope,
  params: URLSearchParams,
  teams: ManagedTeams,
) {
  const chosen = bulkChoiceOf(legalEntities, scope);
  if (!chosen) return null;
  const { from, to } = schedulableMonths(todayInUtc());
  const months = payPeriodsFromTo(
    { frequency: "monthly", periodStart: null },
    from,
    to,
  );
  const monthIn = (name: string) =>
    months.find(({ first }) => first === params.get(name))?.first;
  const range = {
    from: monthIn("from") ?? from,
    to: monthIn("to") ?? to,
  };
  return {
    ...chosen,
    months: months.map((month) => ({
      first: month.first,
      label: payPeriodLabel(month, "monthly"),
    })),
    range,
    size: await entities.sizeOfBulkGeneration(scope, range, teams),
  };
}

/** What the form's fields show for `scope`, and what its toast calls it. */
function bulkChoiceOf(
  legalEntities: readonly GeneratableLegalEntity[],
  scope: BulkGenerationScope,
) {
  if (scope.kind === "all-legal-entities") {
    return { legalEntityId: all, payGroupId: all, name: "all legal entities" };
  }
  if (scope.kind === "legal-entity") {
    const legalEntity = legalEntities.find(
      ({ id }) => id === scope.legalEntityId,
    );
    return (
      legalEntity && {
        legalEntityId: legalEntity.id,
        payGroupId: all,
        name: legalEntity.legalName,
      }
    );
  }
  for (const { id, payGroups } of legalEntities) {
    const payGroup = payGroups.find(({ id }) => id === scope.payGroupId);
    if (payGroup) {
      return {
        legalEntityId: id,
        payGroupId: payGroup.id,
        name: payGroup.name,
      };
    }
  }
  return undefined;
}

export type BulkForm = NonNullable<Awaited<ReturnType<typeof bulkFormOf>>>;

/** The months a wide choice submits, each by its first day. */
export function monthsIn(form: FormData): Months {
  const month = (name: string) => {
    const first = String(form.get(name));
    if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(first)) {
      throw data(null, { status: 400 });
    }
    return first;
  };
  return { from: month("from"), to: month("to") };
}
