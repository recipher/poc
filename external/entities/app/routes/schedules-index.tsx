import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { PayGroupIcon } from "../components/record-icons";
import { payGroupNoun } from "../lib/nouns";

export default function SchedulesIndex() {
  return <NothingChosen icon={PayGroupIcon} noun={payGroupNoun} />;
}
