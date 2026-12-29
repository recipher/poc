import { createContext } from "react";

/**
 * For the dialogs that set one Type in a Region Policy, the Accounts, by
 * name, whose own Policies set that Type, so it won't reach their Workers:
 * `FormDialog` says so. None outside a provider.
 */
export const NotReachedContext = createContext<readonly string[]>([]);
