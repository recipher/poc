import { UsersIcon } from "@heroicons/react/20/solid";
import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { workerNoun } from "../lib/noun";

export function meta() {
  return [{ title: "Workers" }];
}

export default function WorkersIndex() {
  return <NothingChosen icon={UsersIcon} noun={workerNoun} />;
}
