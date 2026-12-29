import { isCountry, type Country } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import { data, redirect } from "react-router";

import { NoPolicy, PolicyPage } from "../components/policy-page";
import { entitlementsDataContext } from "../data/entitlements.server";
import {
  addPolicySetUp,
  previewPolicySetUp,
  formValues,
  policyAction,
} from "../data/policy-actions.server";
import { newPolicyData } from "../data/new-policy.server";
import { policiesDataContext } from "../data/policies.server";
import type { PoliciesData } from "../data/policies-data";
import { policyPageData, viewOf } from "../data/policy-page.server";
import { setsNothing } from "../lib/effective-policy";
import { policyHref, policyName } from "../lib/policies";
import {
  requireAdministratorToWrite,
  requirePolicies,
} from "../lib/sections.server";
import { todayContext } from "../lib/today.server";

import type { Route } from "./+types/policy";

/** Not found: a Country, Region or Account the address names that isn't one. */
function notFound(): never {
  throw data(null, { status: 404 });
}

/**
 * The layer `params` address: a Country, by its code, and one of its
 * Regions, by its ISO 3166-2 code, an Account Time holds a Copy of, with its
 * name, or both, if any. Not found for anything else.
 */
async function layerOf(
  policies: PoliciesData,
  params: { country: string; region?: string; accountId?: string },
) {
  const country = params.country.toUpperCase();
  if (!isCountry(country)) notFound();
  const region = params.region?.toUpperCase() ?? null;
  if (region !== null && !isRegionOf(country, region)) notFound();
  const accountId = params.accountId ?? null;
  let accountName: string | undefined;
  if (accountId !== null) {
    const account = (await policies.listAccounts()).find(
      ({ id }) => id === accountId,
    );
    if (!account) notFound();
    accountName = account.name;
  }
  return { country: country as Country, region, accountId, accountName };
}

/**
 * The page of a Country's, a Region's or an Account's Policy, by its layer, in the
 * view its address asks for, or that there's none there yet, and for that or one
 * that sets nothing, what setting it up starts from: how many Workers it would reach, and its
 * Country's or Region's template, if there is one and it's no Account's. A Country's
 * or Region's code in lower case goes to its address in capitals.
 */
export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  const layer = await layerOf(policies, params);
  const region = "region" in params ? params.region : null;
  if (params.country !== layer.country || region !== layer.region) {
    const { search } = new URL(request.url);
    throw redirect(policyHref(layer) + search);
  }
  const policy = await policies.policyAt(
    layer.country,
    layer.accountId,
    layer.region,
  );
  const name = policyName(layer, layer.accountName);
  const fresh =
    !policy || setsNothing(policy)
      ? await newPolicyData(policies, layer, context.get(todayContext))
      : undefined;
  if (!policy) return { name, page: undefined, fresh };
  return {
    name,
    fresh,
    page: await policyPageData(
      policies,
      context.get(entitlementsDataContext),
      policy,
      viewOf(request),
      context.get(todayContext),
    ),
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `${loaderData.name} Policy` : "Policy" }];
}

/**
 * Adds the Policy at the address, and goes to it, or writes what the
 * page's form says to it or a Type.
 */
export async function action({ request, context, params }: Route.ActionArgs) {
  const policies = context.get(policiesDataContext);
  const layer = await layerOf(policies, params);
  const intent = (await request.clone().formData()).get("intent");
  if (
    intent === "add-policy" &&
    (await request.clone().formData()).has("setup")
  ) {
    const added = await addPolicySetUp(
      context,
      await formValues(request),
      layer.country,
      layer.accountId,
      layer.region,
    );
    if (added === "accountNotFound") notFound();
    if ("ok" in added) return redirect(policyHref(layer));
    return data(added, { status: 400 });
  }
  if (intent === "preview-setup") {
    return previewPolicySetUp(context, await formValues(request), layer);
  }
  if (intent === "add-policy") {
    await requireAdministratorToWrite(context);
    const added = await policies.addPolicy(
      layer.country,
      layer.accountId,
      layer.region,
    );
    if (!added.ok) notFound();
    return redirect(policyHref(layer));
  }
  return policyAction(
    request,
    context,
    layer,
    async (data) =>
      (await data.policyAt(layer.country, layer.accountId, layer.region))?.id,
  );
}

/** A Country, Region or Account Policy, or "No Policy for … yet" with Add. */
export default function Policy({ loaderData }: Route.ComponentProps) {
  const { name, page, fresh } = loaderData;
  return page ? (
    <PolicyPage data={page} fresh={fresh} />
  ) : (
    <NoPolicy name={name} fresh={fresh} />
  );
}
