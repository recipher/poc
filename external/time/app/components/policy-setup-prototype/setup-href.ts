import type { LayerAddress } from "../../lib/effective-policy";
import { policyHref } from "../../lib/policies";

/** PROTOTYPE: the page that sets up the Policy at `layer`. */
export const setupHref = (layer: LayerAddress<string | null>) =>
  policyHref(layer as LayerAddress).replace("/policies/", "/policies/set-up/");
