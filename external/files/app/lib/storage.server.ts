import { Resource } from "sst";

import { type FileStorage, fileStorage } from "../data/file-storage.server";

let made: FileStorage | undefined;

/**
 * The bucket `FilesStorage` links, its receipts sealed with a key derived
 * from Files' own sign-in secret, so every server of a stage opens what
 * another sealed.
 */
function storage(): FileStorage {
  if (!("FilesStorage" in Resource)) {
    throw new Error("Files has no storage on this stage: FilesStorage");
  }
  made ??= fileStorage(Resource.FilesStorage, Resource.FilesAuth.cookieSecret);
  return made;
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
