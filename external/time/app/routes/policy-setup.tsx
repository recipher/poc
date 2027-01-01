import { BackLink } from "@poc/ui/patterns/back-link";
import {
  Link,
  redirect,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import { PolicySetup } from "../components/policy-setup/policy-setup";
import { TimePage } from "../components/time-header";
import { newPolicyData } from "../data/new-policy.server";
import { policiesDataContext } from "../data/policies.server";
import { setsNothing } from "../lib/effective-policy";
import { isAddressOf, layerInAddress } from "../lib/place-in-address.server";
import { policyHref, policyName, policySetupHref } from "../lib/policies";
import { requirePolicies } from "../lib/sections.server";
import { todayContext } from "../lib/today.server";

import type { Route } from "./+types/policy-setup";

/**
 * What setting up the Policy at the address starts from: `from=template`
 * opens it with its Country's or Region's template chosen. A layer whose
 * Policy sets something already goes to that Policy, and a code in lower
 * case to its address in capitals.
 */
export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  const { accountName, ...layer } = await layerInAddress(policies, params);
  const { search, searchParams } = new URL(request.url);
  if (!isAddressOf(params, layer)) {
    throw redirect(policySetupHref(layer) + search);
  }
  const there = await policies.policyAt(layer);
  if (there && !setsNothing(there)) throw redirect(policyHref(layer));
  return {
    title: policyName(layer, accountName),
    fresh: await newPolicyData(policies, layer, context.get(todayContext)),
    fromTemplate: searchParams.get("from") === "template",
  };
}

/**
 * Never while it's open, though checking a setting would: what it's drawn
 * from stays as it was when it opened, and adding it says what's changed.
 */
export const shouldRevalidate = ({
  currentUrl,
  nextUrl,
}: ShouldRevalidateFunctionArgs) => currentUrl.href !== nextUrl.href;

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Set up the ${loaderData.title} Policy`
        : "Set up a Policy",
    },
  ];
}

export default function PolicySetupPage({ loaderData }: Route.ComponentProps) {
  return (
    <TimePage className="flex min-w-0 flex-1 flex-col px-6 pt-6">
      <BackLink
        place="Policies"
        renderLink={(props) => <Link to="/policies" {...props} />}
      />
      <PolicySetup
        // Another layer's starts afresh.
        key={policyHref(loaderData.fresh.layer)}
        {...loaderData}
      />
    </TimePage>
  );
}
