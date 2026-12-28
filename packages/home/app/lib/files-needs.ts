import type { Sections } from "../data/sections.server";
import { chosenAccount } from "./account-filter";

/**
 * What Home asks Files for: what waits for the User, of the one Account
 * they've chosen, or of them all. `null`, and it isn't asked.
 */
export type FilesNeeds = { account: string | null } | null;

/** What someone with `sections`, an Administrator aside, needs of Files. */
export const filesNeeds = ({
  sections: { accounts },
  usesFiles,
}: {
  sections: Sections;
  usesFiles: boolean;
}): FilesNeeds =>
  usesFiles
    ? {
        account:
          accounts && accounts !== "unavailable"
            ? chosenAccount(accounts)
            : null,
      }
    : null;

/** Whether `needs` is something Files wasn't asked for when `asked` was. */
export const isFilesUnasked = (needs: FilesNeeds, asked: FilesNeeds) =>
  needs !== null && (asked === null || asked.account !== needs.account);
