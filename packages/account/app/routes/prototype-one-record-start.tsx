// PROTOTYPE (wayfinder #318), throwaway: picks an Account to stand in for
// "the only Account this User sees".
import { redirect } from "react-router";

import { accountDataContext } from "../data/accounts.server";

import type { Route } from "./+types/prototype-one-record-start";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { accounts } = await context
    .get(accountDataContext)
    .searchAccounts("", { page: 1, size: 1 });
  const account = accounts[0];
  if (!account) throw new Response("Seed some Accounts first", { status: 404 });
  return redirect(
    `/prototype/one-record/${account.id}${new URL(request.url).search}`,
  );
}
