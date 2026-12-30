import type { UserLister, Viewable } from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import { createContext, type RouterContextProvider } from "react-router";

import { timeDataContext } from "../data/workers.server";
import type { AccountApprovers } from "./approval-warnings";

/** FGA's ListUsers, which the root middleware sets for the request. */
export const userListerContext = createContext<UserLister>();

const asked = new WeakMap<object, Promise<Viewable>>();

/**
 * The Accounts whose Approval workflow the request's User may see, asked
 * once a request: with none they have no Approvals. Its list is cached, so a
 * page about one Account still checks that one. Throws a 503 when FGA
 * doesn't answer and nothing is cached.
 */
export function approvalAccountsOf(
  context: Readonly<RouterContextProvider>,
): Promise<Viewable> {
  let accounts = asked.get(context);
  if (!accounts) {
    accounts = askFga(context, (asker) =>
      context.get(timeDataContext).approvalAccounts(asker),
    );
    asked.set(context, accounts);
  }
  return accounts;
}

export async function hasApprovals(context: Readonly<RouterContextProvider>) {
  const accounts = await approvalAccountsOf(context);
  return accounts === "all" || accounts.length > 0;
}

/**
 * Who holds each role on the Account with `accountId`, asked live: only for
 * its own page. Each person is a number, the same in every role, so that no
 * email reaches the browser. Throws a 503 when FGA doesn't answer.
 */
export async function accountApproversOf(
  context: Readonly<RouterContextProvider>,
  accountId: string,
): Promise<AccountApprovers> {
  const users = context.get(userListerContext);
  const [owners, workforceManagers, hrManagers] = await askFga(context, () =>
    Promise.all(
      (["owner", "workforce_manager", "hr_manager"] as const).map((relation) =>
        users.usersOf(`account:${accountId}`, relation),
      ),
    ),
  );
  const people = new Map<string, number>();
  const numbered = (emails: string[] = []) =>
    emails.map((email) => {
      const number = people.get(email) ?? people.size;
      people.set(email, number);
      return number;
    });
  return {
    account_owner: numbered(owners),
    workforce_manager: numbered(workforceManagers),
    hr_manager: numbered(hrManagers),
  };
}
