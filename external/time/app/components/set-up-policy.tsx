import { Button } from "@poc/ui/components/button";
import { Link } from "react-router";

import type { NewPolicyData } from "../data/new-policy.server";
import { setupHref } from "./policy-setup-prototype/setup-href";

/** PROTOTYPE: goes to the page that sets the Policy up, not a dialog. */
export function SetUpPolicy({ fresh }: { name: string; fresh: NewPolicyData }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link to={setupHref(fresh.layer)}>Set it up</Link>
    </Button>
  );
}
