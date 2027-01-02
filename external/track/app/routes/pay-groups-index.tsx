import { UserGroupIcon } from "@heroicons/react/20/solid";
import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { payGroupNoun } from "../lib/nouns";

export default function PayGroupsIndex() {
  return <NothingChosen icon={UserGroupIcon} noun={payGroupNoun} />;
}
