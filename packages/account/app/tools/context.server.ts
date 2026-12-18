import type { Asker } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import {
  type AccountData,
  accountDataContext,
} from "../data/accounts.server.ts";

/**
 * What Account hands its Tools: its data, read as the request's User, and
 * their asker, the same two a loader takes from the request's context.
 */
export interface AccountToolContext {
  accounts: AccountData;
  asker: Asker;
}

/** A request's {@link AccountToolContext}, as the root's middleware left it. */
export function accountToolContext(
  context: Readonly<RouterContextProvider>,
): AccountToolContext {
  return {
    accounts: context.get(accountDataContext),
    asker: context.get(fgaContext),
  };
}
