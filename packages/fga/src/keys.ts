// The local OpenFGA's keys file: what `fga:dev` writes once it has set the
// fixed stores up, and what `sst dev`'s `Fga` link and e2e read (ADR 0038).
// Gitignored: a fresh Postgres volume gets new stores with new ids, so
// `fga:dev` rewrites it each run.

import fs from "node:fs";

/** The keys file's name, at the repo root. */
export const keysFileName = ".fga-keys.json";

/** The local OpenFGA's fixed stores: `dev` for `npm run dev`, `e2e` for the e2e suite. */
export const stores = ["dev", "e2e"] as const;

export type StoreName = (typeof stores)[number];

/** The keys file's contents. */
export interface FgaKeys {
  /** The local OpenFGA's HTTP API. */
  apiUrl: string;
  /** Each store's id, and the id of the model it's on. */
  stores: Record<StoreName, { storeId: string; modelId: string }>;
}

/** The local OpenFGA's HTTP API, on its host port in `compose.yaml`. */
export const localApiUrl = "http://localhost:8089";

/** The keys file at `file`, or undefined if there's none. */
export function readKeys(file: string): FgaKeys | undefined {
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8")) as FgaKeys;
}

/**
 * Writes `keys` to `file`, unless it already holds them, so a run that
 * changes nothing leaves it untouched.
 */
export function writeKeys(file: string, keys: FgaKeys): boolean {
  const contents = `${JSON.stringify(keys, null, 2)}\n`;
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === contents) {
    return false;
  }
  fs.writeFileSync(file, contents);
  return true;
}
