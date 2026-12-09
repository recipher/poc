// What Holidays' e2e server and its stub agree on: ports, URLs, Holidays'
// client at the stub and the stub's Users. Imports no vendored `@poc/*`:
// Playwright's config reads it, and neither Node nor Playwright strips types
// under `node_modules`, where they are. The scripts that do import them run
// under `tsx`.

import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Holidays' port for the suite, and the stub's: their own, 200 above
 * Holidays' `sst dev` port, past the platform's e2e (5273 to 5284), so the
 * suite runs alongside `npm run dev`, `npm run dev:isolated` and the
 * platform's own e2e.
 */
export const holidaysPort = 5380;
export const stubPort = 5381;

/**
 * Holidays in Isolation, at its own hostname, as `dev:isolated` runs it.
 * Browsers resolve `*.localhost` themselves; Node can't, so the suite waits
 * on the server at plain `localhost`, at a static asset, since Isolation
 * redirects its pages to its own hostname.
 */
export const holidaysUrl = `http://holidays.poc.localhost:${holidaysPort}`;
export const holidaysReadyUrl = `http://localhost:${holidaysPort}/favicon.ico`;

/** The stub, standing in for Auth0's domain. */
export const stubHost = `localhost:${stubPort}`;
export const stubUrl = `https://${stubHost}`;

/** Holidays' Auth0 client at the stub, in `HolidaysAuth`'s shape. */
export const holidaysClient = {
  clientId: "poc-e2e-holidays",
  clientSecret: "poc-e2e-holidays-secret",
  cookieSecret: "poc-e2e-holidays-cookie-secret-long-enough-to-encrypt",
};

/** The Shell's client id, which the `Auth0` link carries. */
export const shellClientId = "poc-e2e-shell";

/**
 * The stub's Users, who sign in without a password: alice is an
 * Administrator, in the suite's FGA store, and bob isn't. Keyed by id, their
 * ID tokens' `sub`. Their Auth0 roles are only for the stub's ID tokens:
 * FGA alone decides who may use Holidays, and the Isolated navigation.
 */
export const users = {
  alice: {
    name: "Alice Martin",
    email: "alice@example.com",
    roles: ["administrator"],
  },
  bob: { name: "Bob Okafor", email: "bob@example.com", roles: [] },
} as const;

export type UserName = keyof typeof users;

/** The suite's own database, beside Holidays' dev one. */
export const e2eDatabase = "holidays_e2e";

/**
 * Holidays' connection to it, as `holidays_app` on the local container: the
 * `HolidaysDatabase` link's properties. `@poc/db/local`'s `appConnection`,
 * which `database.ts` checks it against, as `sst dev`'s link has them.
 */
export const e2eConnection = {
  host: "localhost",
  port: 5433,
  database: e2eDatabase,
  user: "holidays_app",
  password: "holidays_app",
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
export const fgaStore = "holidays-e2e";

/**
 * Where `e2e/fga.ts` writes the store's `HolidaysFga` link properties (its
 * API URL, store id and model id), for Playwright's config to hand Holidays.
 * Git-ignored: a fresh Postgres volume gives the store a new id.
 */
export const fgaFile = fileURLToPath(new URL("./.fga.json", import.meta.url));
