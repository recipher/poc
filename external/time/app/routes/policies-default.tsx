import { toastSubmission } from "@poc/ui/react-router";

import { PolicyPage } from "../components/policy-page";
import { entitlementsDataContext } from "../data/entitlements.server";
import { policyAction } from "../data/policy-actions.server";
import { policiesDataContext } from "../data/policies.server";
import { policyPageData, viewOf } from "../data/policy-page.server";
import { requirePolicies } from "../lib/sections.server";
import { policyToasts } from "../lib/policy-toasts";
import { todayContext } from "../lib/today.server";
import { actionKeepingDialog, isSaved } from "../lib/warning-action";

import type { Route } from "./+types/policies-default";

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

export async function action({ request, context }: Route.ActionArgs) {
  return policyAction(
    request,
    context,
    { country: null, region: null, accountId: null },
    async (policies) => (await policies.defaultPolicy()).id,
  );
}

export function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(
    () => actionKeepingDialog(request, serverAction),
    request,
    policyToasts,
    isSaved,
  );
}

export default function DefaultPolicy({ loaderData }: Route.ComponentProps) {
  return <PolicyPage data={loaderData} />;
}
