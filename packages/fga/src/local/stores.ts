// The local OpenFGA's fixed stores (ADR 0038): making each up to date, and
// emptying e2e's, through `StoreAdmin`, the few calls they need.

import { transformer } from "@openfga/syntax-transformer";

import {
  administratorTuple,
  platform,
  type Tuple,
  userObject,
} from "../model.ts";

export type { Tuple };

/**
 * A User's object, for the hand-run scripts: an email FGA can't know is
 * refused naming it, as the one running the script typed it, unlike
 * `userObject`, whose error may reach a log.
 */
export function namedUserObject(email: string): string {
  try {
    return userObject(email);
  } catch {
    throw new Error(
      `FGA can't know a User by "${email}": an email can't be empty or contain # or :.`,
    );
  }
}

/** The tuple making `email` an Administrator, refused as {@link namedUserObject} does. */
export function namedAdministratorTuple(email: string): Tuple {
  namedUserObject(email);
  return administratorTuple(email);
}

/** What setting up a store needs of OpenFGA. */
export interface StoreAdmin {
  listStores(): Promise<{ id: string; name: string }[]>;
  /** Creates a store named `name`, giving its id. */
  createStore(name: string): Promise<string>;
  /** The store's latest model, as DSL, or undefined if it has none. */
  latestModel(
    storeId: string,
  ): Promise<{ id: string; dsl: string } | undefined>;
  /** Writes `dsl` as the store's model, giving its id. */
  writeModel(storeId: string, dsl: string): Promise<string>;
  /** Every tuple in the store, or every one on `filter`'s object and relation. */
  read(
    storeId: string,
    filter?: { object: string; relation: string },
  ): Promise<Tuple[]>;
  /**
   * Writes and deletes tuples in one request, ignoring a write that's there
   * already and a delete that isn't.
   */
  write(
    storeId: string,
    changes: { writes?: Tuple[]; deletes?: Tuple[] },
  ): Promise<void>;
}

export interface StoreIds {
  storeId: string;
  modelId: string;
}

/**
 * The model's meaning, so two can be compared: its JSON with every object's
 * keys sorted, since OpenFGA gives a type's relations back sorted by name,
 * and nulls dropped.
 */
function canonical(dsl: string): string {
  return JSON.stringify(
    transformer.transformDSLToJSONObject(dsl),
    (_, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value)
              .filter(([, each]) => each !== null)
              .sort(([a], [b]) => a.localeCompare(b)),
          )
        : value,
  );
}

/**
 * Makes the store named `name` up to date: creates it if there's none,
 * writes `dsl` as its model unless it already is, and writes the fixed
 * tuples. Given `administrators` (emails), makes each an Administrator and
 * removes any other; without, leaves the Administrators alone. Running it
 * again changes nothing.
 */
export async function setUpStore(
  admin: StoreAdmin,
  {
    name,
    dsl,
    fixedTuples,
    administrators,
  }: {
    name: string;
    dsl: string;
    fixedTuples: Tuple[];
    administrators?: string[];
  },
): Promise<StoreIds> {
  const wanted = administrators?.map(namedAdministratorTuple);
  const existing = (await admin.listStores()).find(
    (store) => store.name === name,
  );
  const storeId = existing?.id ?? (await admin.createStore(name));
  const modelId = await setUpModel(admin, storeId, { dsl, fixedTuples });
  if (wanted) await syncAdministrators(admin, storeId, wanted);
  return { storeId, modelId };
}

/**
 * Makes the store's model and fixed tuples up to date, as every deploy of a
 * stage with FGA does (ADR 0039): writes `dsl` as the store's model unless
 * its latest already means the same, then writes the fixed tuples, leaving
 * every other tuple alone. Gives the id of the model the store is on.
 */
export async function setUpModel(
  admin: StoreAdmin,
  storeId: string,
  { dsl, fixedTuples }: { dsl: string; fixedTuples: Tuple[] },
): Promise<string> {
  const latest = await admin.latestModel(storeId);
  const modelId =
    latest && canonical(latest.dsl) === canonical(dsl)
      ? latest.id
      : await admin.writeModel(storeId, dsl);
  await writeAll(admin, storeId, { writes: fixedTuples });
  return modelId;
}

/**
 * Makes each of `emails` an Administrator, by their lowercased email,
 * leaving every other Administrator alone. Refuses them all, writing none,
 * if any has `#` or `:`. Granting one already made changes nothing.
 */
export async function grantAdministrators(
  admin: StoreAdmin,
  storeId: string,
  emails: string[],
): Promise<void> {
  await writeAll(admin, storeId, {
    writes: emails.map(namedAdministratorTuple),
  });
}

async function syncAdministrators(
  admin: StoreAdmin,
  storeId: string,
  wanted: Tuple[],
): Promise<void> {
  const current = await admin.read(storeId, {
    object: platform,
    relation: "administrator",
  });
  const has = (tuples: Tuple[], { user }: Tuple) =>
    tuples.some((tuple) => tuple.user === user);
  await writeAll(admin, storeId, {
    writes: wanted.filter((tuple) => !has(current, tuple)),
    deletes: current.filter((tuple) => !has(wanted, tuple)),
  });
}

/** The most tuples one write request carries. */
export const batchSize = 40;

/** Writes, then deletes, `batchSize` tuples a request. */
export async function writeAll(
  admin: Pick<StoreAdmin, "write">,
  storeId: string,
  { writes = [], deletes = [] }: { writes?: Tuple[]; deletes?: Tuple[] },
): Promise<void> {
  for (let i = 0; i < writes.length; i += batchSize) {
    await admin.write(storeId, { writes: writes.slice(i, i + batchSize) });
  }
  for (let i = 0; i < deletes.length; i += batchSize) {
    await admin.write(storeId, { deletes: deletes.slice(i, i + batchSize) });
  }
}

/**
 * Empties the store, `batchSize` tuples at a time, then writes the fixed
 * tuples and makes `administrators` (emails) its only Administrators, as
 * e2e's global setup does on each run.
 */
export async function resetStore(
  admin: StoreAdmin,
  storeId: string,
  {
    fixedTuples,
    administrators,
  }: { fixedTuples: Tuple[]; administrators: string[] },
): Promise<void> {
  await writeAll(admin, storeId, { deletes: await admin.read(storeId) });
  await writeAll(admin, storeId, {
    writes: [...fixedTuples, ...administrators.map(namedAdministratorTuple)],
  });
}
