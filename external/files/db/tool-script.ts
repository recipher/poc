// `npm run tool`: runs one of Files' Tools as a given User, without the
// Shell (the platform's `@poc/tools` README, "Running a Tool by hand"):
//
//   npm run tool -- find_transfers '{"direction":"received"}' --as alice@example.com
//
// It reads the local `files` database as `files_app` and asks the local
// OpenFGA's `dev` store, as `npm run dev` does, from the platform's keys file
// at the repo root, so it needs `npm run db:dev` here and `npm run fga:dev`
// there to have run. It hands over no file and writes nothing.
import { fileURLToPath } from "node:url";

import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { memoryPublisher } from "@poc/events/server";
import {
  fgaAsker,
  fgaReader,
  fgaReaderLink,
  unavailableUserLister,
} from "@poc/fga";
import { toolScript } from "@poc/tools/script";

import { fileStorage } from "../app/data/file-storage.server.ts";
import { createFilesData } from "../app/data/files.server.ts";
import { storedFiles } from "../app/data/stored-files.server.ts";
import { slug } from "../app/lib/slug.ts";
import { filesTools } from "../app/tools/index.ts";
import { localFgaLink } from "../infra/fga-link.ts";
import { devBucket, localStorageLink } from "../storage/constants.ts";
import type { DB } from "./types.ts";

const db = createDb<DB>(appConnection(slug), { max: 1 });

/** The platform's checkout, two levels up, where its keys file is. */
const platform = fileURLToPath(new URL("../../..", import.meta.url));

const storage = localStorageLink(devBucket);

await toolScript({
  slug,
  tools: filesTools,
  // Read once a Tool is run, so the usage needs no keys file.
  asker: (email) =>
    fgaAsker({
      client: fgaReader(
        fgaReaderLink({ FilesFga: localFgaLink(platform) }, "FilesFga")!,
      ),
      email,
    }),
  context: (user, asker) => ({
    // Tools only look things up, so nothing asks these for a file, a check,
    // an Erase or the Bus.
    files: createFilesData(db, {
      user,
      asker,
      lister: unavailableUserLister(),
      storage: fileStorage(storage, "tool-script"),
      stored: storedFiles(storage),
      checks: { schedule: async () => {} },
      erasureDb: () => db,
      publisher: memoryPublisher(),
    }),
  }),
  close: () => db.destroy(),
});
