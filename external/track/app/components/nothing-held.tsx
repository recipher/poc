import {
  ClipboardDocumentCheckIcon,
  UserGroupIcon,
} from "@heroicons/react/20/solid";
import { NothingYet } from "@poc/ui/patterns/empty-state";

import { payGroupNoun, payRunNoun } from "../lib/nouns";

/**
 * In place of Pay runs while the User may see none at all: the same for every
 * role, so it says nothing of other Accounts.
 */
export function NoPayRunsHeld() {
  return (
    <NothingYet
      icon={ClipboardDocumentCheckIcon}
      noun={payRunNoun}
      line="Pay runs appear here once a Schedule is Live."
    />
  );
}

/** The same, in place of Pay groups. */
export function NoPayGroupsHeld() {
  return (
    <NothingYet
      icon={UserGroupIcon}
      noun={payGroupNoun}
      line="Pay groups appear here once a Schedule of theirs is Live."
    />
  );
}
