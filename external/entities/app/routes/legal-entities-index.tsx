import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { LegalEntityIcon } from "../components/record-icons";
import { legalEntityNoun } from "../lib/nouns";

export default function LegalEntitiesIndex() {
  return <NothingChosen icon={LegalEntityIcon} noun={legalEntityNoun} />;
}
