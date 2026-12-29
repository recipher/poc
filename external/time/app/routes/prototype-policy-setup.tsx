/**
 * PROTOTYPE, throwaway. The question: how should an Administrator set a new
 * Policy up in one go, if not in a dialog? Three variants, `?variant=A|B|C`,
 * in a page of its own at `/policies/set-up/<the Policy's address>`, on real
 * data and the real settings forms. Adding is a stub: it shows what would be
 * sent and writes nothing.
 */
import { redirect } from "react-router";

import { PolicySetupPrototype } from "../components/policy-setup-prototype/prototype";
import { TimePage } from "../components/time-header";
import { policiesDataContext } from "../data/policies.server";
import { setsNothing } from "../lib/effective-policy";
import { notFound, placeInAddress } from "../lib/place-in-address.server";
import { policyHref, policyName } from "../lib/policies";
import { requirePolicies } from "../lib/sections.server";

import type { Route } from "./+types/prototype-policy-setup";

export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  const [listed, accounts] = await Promise.all([
    policies.listPolicies(),
    policies.listAccounts(),
  ]);
  const accountId = params.accountId ?? null;
  const account = accounts.find(({ id }) => id === accountId);
  if (accountId !== null && !account) notFound();
  const layer = {
    ...placeInAddress(params as { country: string; region?: string }),
    accountId,
  };
  const there = await policies.policyAt(layer);
  if (there && !setsNothing(there)) throw redirect(policyHref(layer));
  return {
    layer,
    listed,
    title: policyName(layer, account?.name),
    fromTemplate: new URL(request.url).searchParams.get("from") === "template",
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `Set up ${loaderData?.title ?? "a Policy"}` }];
}

export default function PrototypePolicySetup({
  loaderData,
}: Route.ComponentProps) {
  return (
    <TimePage className="flex min-w-0 flex-1 flex-col px-6 pt-6">
      <PolicySetupPrototype
        key={policyHref(loaderData.layer)}
        {...loaderData}
      />
    </TimePage>
  );
}
