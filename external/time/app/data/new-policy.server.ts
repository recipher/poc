import { newId } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";

import { adoptable } from "../lib/country-templates/adopting";
import { templateFor } from "../lib/country-templates/index";
import type { AdoptableTemplate } from "../lib/country-templates/template";
import type { ListedPolicy, PoliciesData, PolicyPlace } from "./policies-data";

/** What setting up a Policy at a layer with none starts from. */
export interface NewPolicyData {
  /** Where it would be, and the Policies there are, to say whom it won't reach. */
  layer: PolicyPlace;
  listed: ListedPolicy[];
  /** How many Workers, Archived ones aside, it would be a layer of. */
  reaches: number;
  /** Its Country's template, ready to adopt, for a Country Policy whose Country has one. */
  template?: AdoptableTemplate;
}

/** What setting up the Policy at `layer`, which has none, starts from. */
export async function newPolicyData(
  policies: PoliciesData,
  layer: PolicyPlace & { country: Country },
): Promise<NewPolicyData> {
  const template =
    layer.region === null && layer.accountId === null
      ? templateFor(layer.country)
      : undefined;
  const [{ total: reaches }, types, listed] = await Promise.all([
    policies.workersUnder(layer, { size: 1 }),
    template ? policies.listTypes() : [],
    policies.listPolicies(),
  ]);
  return {
    layer: {
      country: layer.country,
      region: layer.region,
      accountId: layer.accountId,
    },
    listed,
    reaches,
    ...(template && { template: adoptable(template, types, newId) }),
  };
}
