import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { PayrollProviderIcon } from "../components/record-icons";
import { payrollProviderNoun } from "../lib/nouns";

export default function PayrollProvidersIndex() {
  return (
    <NothingChosen icon={PayrollProviderIcon} noun={payrollProviderNoun} />
  );
}
