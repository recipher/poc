import { Resource } from "sst";

import { type FileStorage, fileStorage } from "../data/file-storage.server";
import { type StoredFiles, storedFiles } from "../data/stored-files.server";

let made: FileStorage | undefined;
let stored: StoredFiles | undefined;

/**
 * The bucket `FilesStorage` links, its receipts sealed with a key derived
 * from Files' own sign-in secret, so every server of a stage opens what
 * another sealed.
 */
function storage(): FileStorage {
  made ??= fileStorage(storageLink(), Resource.FilesAuth.cookieSecret);
  return made;
}

/** The `FilesStorage` link. Throws on a stage without one. */
export function storageLink() {
  if (!("FilesStorage" in Resource)) {
    throw new Error("Files has no storage on this stage: FilesStorage");
  }
  return Resource.FilesStorage;
}

/**
 * Files' storage, one client for the process, made when it's first asked
 * for a file, so that a stage without it still serves every page.
 */
export const filesStorage: FileStorage = {
  signUpload: async (...asked) => storage().signUpload(...asked),
  arrived: async (...asked) => storage().arrived(...asked),
  signDownload: async (...asked) => storage().signDownload(...asked),
};

/** The files already there, for Files' server, which may only delete them. */
export const filesStored: Pick<StoredFiles, "delete"> = {
  async delete(keys) {
    stored ??= storedFiles(storageLink());
    return stored.delete(keys);
  },
};
