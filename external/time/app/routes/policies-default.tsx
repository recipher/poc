import { PolicyPage } from "../components/policy-page";
import { entitlementsDataContext } from "../data/entitlements.server";
import { policyAction } from "../data/policy-actions.server";
import { policiesDataContext } from "../data/policies.server";
import { policyPageData, viewOf } from "../data/policy-page.server";
import { requirePolicies } from "../lib/sections.server";
import { todayContext } from "../lib/today.server";

import type { Route } from "./+types/policies-default";

/** The Default Policy's page, in the view its address asks for. */
export async function loader({ request, context }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  return policyPageData(
    policies,
    context.get(entitlementsDataContext),
    await policies.defaultPolicy(),
    viewOf(request),
    context.get(todayContext),
  );
}

export function meta() {
  return [{ title: "Default Policy" }];
}

/** Writes what the page's form says to the Default Policy or a Type. */
export async function action({ request, context }: Route.ActionArgs) {
  return policyAction(
    request,
    context,
    { country: null, region: null, accountId: null },
    async (policies) => (await policies.defaultPolicy()).id,
  );
}

/**
 * The Default Policy's page: its grid of one column, the Leave year's
 * start and then the Types by Family, each cell opening the dialog that
 * sets the Type's settings, with Add a Type and "Show archived Types"
 * under it, and the Workers it's a layer of: every one.
 */
export default function DefaultPolicy({ loaderData }: Route.ComponentProps) {
  return <PolicyPage data={loaderData} />;
}
