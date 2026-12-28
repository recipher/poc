import { newId } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";

import type { GridLayer } from "../components/policy-grid";
import { adoptable } from "../lib/country-templates/adopting";
import { templateFor } from "../lib/country-templates/index";
import type { AdoptableTemplate } from "../lib/country-templates/template";
import type { Type } from "../lib/policies";
import type { ListedPolicy, PoliciesData, PolicyPlace } from "./policies-data";
import { layersAbove } from "./policy-layers.server";
import { namedIn } from "./policy-page.server";

/** What setting up a Policy at a layer with none starts from. */
export interface NewPolicyData {
  /** Where it would be, and the Policies there are, to say whom it won't reach. */
  layer: PolicyPlace;
  listed: ListedPolicy[];
  /** The Policies it would sit under, named, the Default first. */
  above: GridLayer[];
  /** Every Type, Archived ones included. */
  types: Type[];
  /** Today, which a Required Timesheet's date starts from. */
  today: string;
  /** How many Workers, Archived ones aside, it would be a layer of. */
  reaches: number;
  /** Its Country's template, ready to adopt, for a Country Policy whose Country has one. */
  template?: AdoptableTemplate;
}

/** What setting up the Policy at `layer`, which has none, starts from on `today`. */
export async function newPolicyData(
  policies: PoliciesData,
  layer: PolicyPlace & { country: Country },
  today: string,
): Promise<NewPolicyData> {
  const template =
    layer.region === null && layer.accountId === null
      ? templateFor(layer.country)
      : undefined;
  const [{ total: reaches }, types, listed, inUse] = await Promise.all([
    policies.workersUnder(layer, { size: 1 }),
    policies.listTypes(),
    policies.listPolicies(),
    policies.policiesInUse(),
  ]);
  return {
    layer: {
      country: layer.country,
      region: layer.region,
      accountId: layer.accountId,
    },
    listed,
    above: layersAbove(inUse, layer).map(namedIn(listed)),
    types,
    today,
    reaches,
    ...(template && { template: adoptable(template, types, newId) }),
  };
}
