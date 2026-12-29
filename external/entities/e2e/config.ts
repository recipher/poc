// What Entities' e2e server and its stub agree on: ports, URLs, Entities'
// client at the stub and the stub's Users. Imports no vendored `@poc/*`:
// Playwright's config reads it, and neither Node nor Playwright strips types
// under `node_modules`, where they are. The scripts that do import them run
// under `tsx`.

import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Entities' port for the suite, and the stub's: their own, 200 above
 * Entities' `sst dev` port, past the platform's e2e (5273 to 5284) and
 * Holidays' (5380 and 5381), so the suite runs alongside `npm run dev`,
 * `npm run dev:isolated`, the platform's own e2e and Holidays'.
 */
export const entitiesPort = 5382;
export const stubPort = 5383;

/**
 * Entities in Isolation, at its own hostname, as `dev:isolated` runs it.
 * Browsers resolve `*.localhost` themselves; Node can't, so the suite waits
 * on the server at plain `localhost`, at a static asset, since Isolation
 * redirects its pages to its own hostname.
 */
export const entitiesUrl = `http://entities.poc.localhost:${entitiesPort}`;
export const entitiesReadyUrl = `http://localhost:${entitiesPort}/favicon.ico`;

/** The stub, standing in for Auth0's domain. */
export const stubHost = `localhost:${stubPort}`;
export const stubUrl = `https://${stubHost}`;

/** Entities' Auth0 client at the stub, in `EntitiesAuth`'s shape. */
export const entitiesClient = {
  clientId: "poc-e2e-entities",
  clientSecret: "poc-e2e-entities-secret",
  cookieSecret: "poc-e2e-entities-cookie-secret-long-enough-to-encrypt",
};

/** The Shell's client id, which the `Auth0` link carries. */
export const shellClientId = "poc-e2e-shell";

/**
 * The stub's Users, who sign in without a password: alice is an
 * Administrator, in the suite's FGA store, bob isn't, and paula is a
 * Payroll manager of Acme Construction (`payrollManager`). nora becomes a
 * member of Northgate Payroll Services in the test that adds her, and ines of
 * an Account team in the test that adds it. Keyed by id, their ID
 * tokens' `sub`. FGA alone decides who may use Entities, and the Isolated
 * navigation.
 */
export const users = {
  alice: { name: "Alice Martin", email: "alice@example.com" },
  bob: { name: "Bob Okafor", email: "bob@example.com" },
  paula: { name: "Paula Grant", email: "paula@example.com" },
  nora: { name: "Nora Reid", email: "nora@northgate.test" },
  ines: { name: "Ines Rocha", email: "ines@example.com" },
} as const;

/**
 * The seeded Account whose Payroll manager paula is, in the suite's FGA
 * store as the Account App would write it (ADR 0062): Acme Construction,
 * with three Legal Entities.
 */
export const payrollManagerOf = {
  id: "01KH2DJ200SHCYE5YWRWCEN6CD",
  name: "Acme Construction",
  country: "GB",
  region: "GB-ENG",
};

export type UserName = keyof typeof users;

/**
 * The seeded Account whose Copy the suite's database setup Archives, by a
 * hand-made `Account archived` through `receive` (`database.ts`): Cobalt
 * Facilities, which has no Legal Entities.
 */
export const archivedAccount = {
  id: "01KHHVYC00NXFW6B26SM9D5VRJ",
  name: "Cobalt Facilities",
};

/** The suite's own database, beside Entities' dev one. */
export const e2eDatabase = "entities_e2e";

/**
 * Entities' connection to it, as `entities_app` on the local container: the
 * `EntitiesDatabase` link's properties. `@poc/db/local`'s `appConnection`,
 * which `database.ts` checks it against, as `sst dev`'s link has them.
 */
export const e2eConnection = {
  host: "localhost",
  port: 5433,
  database: e2eDatabase,
  user: "entities_app",
  password: "entities_app",
  ssl: false,
};

/**
 * The stub's self-signed certificate, made before the suite starts, in a
 * git-ignored folder. The files are `@poc/stub/certificate`'s
 * `certificateFiles`, named here so Playwright's config needn't import it.
 */
export const certificateDir = fileURLToPath(
  new URL("./.certificate/", import.meta.url),
);
export const certificateFile = join(certificateDir, "cert.pem");
export const keyFile = join(certificateDir, "key.pem");

/**
 * The suite's own store in the local OpenFGA, beside the platform's `dev`
 * and `e2e` stores in the same container. `e2e/fga.ts` sets it up, empties
 * it and seeds it on every run, with alice its only Administrator.
 */
export const fgaStore = "entities-e2e";

/**
 * Where `e2e/fga.ts` writes the store's `EntitiesFga` link properties (its
 * API URL, store id and model id), for Playwright's config to hand Entities.
 * Git-ignored: a fresh Postgres volume gives the store a new id.
 */
export const fgaFile = fileURLToPath(new URL("./.fga.json", import.meta.url));
