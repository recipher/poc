import type { Sections } from "../data/sections.server";
import { chosenAccount } from "./account-filter";

export type FilesNeeds = { account: string | null } | null;

export const filesNeeds = ({
  sections: { accounts },
  usesFiles,
}: {
  sections: Pick<Sections, "accounts">;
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

export const isFilesUnasked = (needs: FilesNeeds, asked: FilesNeeds) =>
  needs !== null && (asked === null || asked.account !== needs.account);
