// The local Novu's keys file: what `novu:dev` writes once it has set the
// local Novu up, and what `sst dev`'s `Novu` link and e2e read. Gitignored:
// a fresh Novu volume has new keys, so `novu:dev` rewrites it each run.

import fs from "node:fs";

/** The keys file's name, at the repo root. */
export const keysFileName = ".novu-keys.json";

/**
 * The local Novu's organisations: `dev` for `npm run dev`, `e2e` for the
 * e2e suite, kept apart in one instance (ADR 0022).
 */
export const organisations = ["dev", "e2e"] as const;

export type Organisation = (typeof organisations)[number];

/** What the `Novu` link carries: one Novu environment's keys and URLs. */
export interface NovuLink {
  /** The environment's secret key: server-side only. */
  secretKey: string;
  /** The environment's identifier, which the browser opens Novu with. */
  applicationIdentifier: string;
  apiUrl: string;
  socketUrl: string;
  /**
   * Whether the environment sends email: true locally (to Mailpit), and on
   * a deployed stage only once infra lists it as sending email
   * (`infra/novu.ts`' `emailStages`). Without it, nothing should need
   * Novu to email anyone.
   */
  email: boolean;
}

/** The keys file's contents. */
export interface NovuKeys {
  apiUrl: string;
  socketUrl: string;
  organisations: Record<
    Organisation,
    Pick<NovuLink, "secretKey" | "applicationIdentifier">
  >;
}

/** The local Novu's URLs: its api's and ws's host ports in `compose.yaml`. */
export const localUrls = {
  apiUrl: "http://localhost:3000",
  socketUrl: "http://localhost:3002",
};

/**
 * Mailpit's web UI and API, on its host port in `compose.yaml`: every email
 * the local Novu sends, from either organisation, lands there (ADR 0032).
 */
export const mailpitUrl = "http://localhost:8025";

/** The keys file at `file`, or undefined if there's none. */
export function readKeys(file: string): NovuKeys | undefined {
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8")) as NovuKeys;
}

/**
 * Writes `keys` to `file`, unless it already holds them, so a run that
 * changes nothing leaves it untouched.
 */
export function writeKeys(file: string, keys: NovuKeys): boolean {
  const contents = `${JSON.stringify(keys, null, 2)}\n`;
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === contents) {
    return false;
  }
  fs.writeFileSync(file, contents);
  return true;
}

/**
 * One organisation's `Novu` link, from the keys file's contents: sending
 * email, to Mailpit.
 */
export function novuLink(keys: NovuKeys, organisation: Organisation): NovuLink {
  return {
    ...keys.organisations[organisation],
    apiUrl: keys.apiUrl,
    socketUrl: keys.socketUrl,
    email: true,
  };
}
