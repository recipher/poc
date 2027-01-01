import { BuildingOfficeIcon } from "@heroicons/react/20/solid";
import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { accountNoun } from "../lib/noun";

export function meta() {
  return [{ title: "Accounts" }];
}

/** Beside the list when no Account is chosen. */
export default function AccountsIndex() {
  return <NothingChosen icon={BuildingOfficeIcon} noun={accountNoun} />;
}
