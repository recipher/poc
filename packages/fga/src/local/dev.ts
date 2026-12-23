// `npm run fga:dev` and e2e's reset of its store (ADR 0038).

import { fileURLToPath } from "node:url";

import {
  type FgaKeys,
  keysFileName,
  localApiUrl,
  readKeys,
  type StoreName,
  stores,
  writeKeys,
} from "../keys.ts";
import {
  type FgaReaderLink,
  type FgaWriterLink,
  uncredentialedLinks,
} from "../client.ts";
import { fixedTuples, modelDsl } from "../model.ts";
import { fgaWriter, type TupleWriter } from "../server/writer.ts";
import { localAdministrators } from "./administrators.ts";
import { up } from "./docker.ts";
import { openFgaAdmin } from "./openfga.ts";
import { resetStore, setUpStore, type StoreIds } from "./stores.ts";

/** The repo's root, where `.env` and the keys file are. */
const root = fileURLToPath(new URL("../../../../", import.meta.url));

export const keysFile = fileURLToPath(
  new URL(`../../../../${keysFileName}`, import.meta.url),
);

/**
 * What `npm run dev` runs first: starts the local OpenFGA, makes each fixed
 * store up to date (`setUpStore`), with the `dev` store's Administrators
 * those in `POC_ADMINISTRATORS`, or left as they are where it isn't set,
 * and writes their ids to the keys file. Running it again changes nothing.
 */
export async function dev(): Promise<void> {
  await up();
  const admin = openFgaAdmin(localApiUrl);
  const dsl = modelDsl();
  const keys: FgaKeys = {
    apiUrl: localApiUrl,
    stores: {} as FgaKeys["stores"],
  };
  for (const name of stores) {
    keys.stores[name] = await setUpStore(admin, {
      name,
      dsl,
      fixedTuples,
      administrators:
        name === "dev" ? localAdministrators({ root }) : undefined,
    });
    console.log(`FGA ${name}: set up`);
  }
  console.log(
    writeKeys(keysFile, keys)
      ? `FGA: wrote ${keysFile}`
      : `FGA: ${keysFile} is up to date`,
  );
}

/**
 * A writer to the local OpenFGA's `store`, for the local `db:*` scripts'
 * and e2e's drains of the tuple outboxes. It reads the keys file when it
 * first writes, and says to run `npm run fga:dev` without it.
 */
export function localWriter(store: StoreName): TupleWriter {
  return fgaWriter(() => localLinks(store).writer);
}

/**
 * The reader's and the writer's links to the local OpenFGA's `store`, from
 * the keys file: one store, without credentials, so the two are the same
 * but for their type. Says to run `npm run fga:dev` without the file.
 */
export function localLinks(store: StoreName): {
  reader: FgaReaderLink;
  writer: FgaWriterLink;
} {
  const keys = readKeys(keysFile);
  if (!keys) {
    throw new Error(
      `There's no ${keysFileName}: run npm run fga:dev first, then try again.`,
    );
  }
  return uncredentialedLinks({ apiUrl: keys.apiUrl, ...keys.stores[store] });
}

/**
 * Empties the `e2e` store and rewrites its fixed tuples, with
 * `administrators` (emails) its only Administrators, as e2e's global setup
 * does before it recreates the databases. Needs `fga:dev` to have run.
 */
export async function resetE2eStore(administrators: string[]): Promise<void> {
  const keys = readKeys(keysFile);
  if (!keys) {
    throw new Error(`There's no ${keysFileName}: run npm run fga:dev first.`);
  }
  await resetStore(openFgaAdmin(keys.apiUrl), keys.stores.e2e.storeId, {
    fixedTuples,
    administrators,
  });
}

/**
 * Makes the local OpenFGA's store named `name` up to date, creating it if
 * there's none, then empties it and rewrites its fixed tuples, with
 * `administrators` (emails) its only Administrators. For an External App's
 * e2e, whose store is its own (`holidays-e2e`, `entities-e2e`, `time-e2e`, `track-e2e`), beside the fixed ones in the
 * same container. Gives the store's API URL, id and model id. Needs the
 * local OpenFGA running (`up`).
 */
export async function resetLocalStore(
  name: string,
  administrators: string[],
): Promise<StoreIds & { apiUrl: string }> {
  const admin = openFgaAdmin(localApiUrl);
  const ids = await setUpStore(admin, {
    name,
    dsl: modelDsl(),
    fixedTuples,
  });
  await resetStore(admin, ids.storeId, { fixedTuples, administrators });
  return { apiUrl: localApiUrl, ...ids };
}
