import { Button } from "@poc/ui/components/button";
import { Link } from "react-router";

import type { LayerAddress } from "../lib/effective-policy";
import { policySetupHref } from "../lib/policies";

export const SetUpPolicy = ({ layer }: { layer: LayerAddress<string> }) => (
  <Button asChild variant="outline" size="sm">
    <Link to={policySetupHref(layer)}>Set it up</Link>
  </Button>
);
