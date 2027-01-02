import { ClipboardDocumentCheckIcon } from "@heroicons/react/20/solid";
import { NothingChosen } from "@poc/ui/patterns/empty-state";

import { payRunNoun } from "../lib/nouns";

export default function PayRunsIndex() {
  return <NothingChosen icon={ClipboardDocumentCheckIcon} noun={payRunNoun} />;
}
