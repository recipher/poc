import { useOutletContext } from "react-router";

/**
 * What the Accounts layout tells its pages through its `Outlet`'s context:
 * whether the User sees exactly one Account, so its page and edit form show
 * it in the profile split, with no list.
 */
export interface AccountsOutlet {
  oneAccount: boolean;
}

/** Whether the page shows its Account in the profile split. */
export function useOneAccount(): boolean {
  return useOutletContext<AccountsOutlet | undefined>()?.oneAccount ?? false;
}
