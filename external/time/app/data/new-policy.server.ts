import { newId } from "@poc/db";
import type { Country } from "@poc/ui/lib/countries";

import type { GridLayer } from "../components/policy-grid";
import { adoptable } from "../lib/country-templates/adopting";
import { templateFor, templateForLayer } from "../lib/country-templates/index";
import { whyNoTemplate } from "../lib/country-templates/regions-without-a-template";
import type { AdoptableTemplate } from "../lib/country-templates/template";
import type { LayerAddress } from "../lib/effective-policy";
import type { Type } from "../lib/policies";
import type { ListedPolicy, PoliciesData } from "./policies-data";
import { layersAbove } from "./policy-layers.server";
import { namedIn } from "./policy-page.server";

export interface NewPolicyData {
  /** Where it would be, and the Policies there are, to say whom it won't reach. */
  layer: LayerAddress<Country>;
  listed: ListedPolicy[];
  above: GridLayer[];
  types: Type[];
  today: string;
  reaches: number;
  template?: AdoptableTemplate;
  noTemplate?: string;
  countryHasTemplate: boolean;
}

export async function newPolicyData(
  policies: PoliciesData,
  layer: LayerAddress<Country>,
  today: string,
): Promise<NewPolicyData> {
  const template = templateForLayer(layer);
  const noTemplate = template ? undefined : whyNoTemplate(layer);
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
    ...(noTemplate && { noTemplate }),
    countryHasTemplate: templateFor(layer.country) !== undefined,
    ...(template && { template: adoptable(template, types, newId) }),
  };
}
