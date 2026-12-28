// What Files' e2e server and its stub agree on: ports, URLs, Files'
// client at the stub and the stub's Users. Imports no vendored `@poc/*`:
// Playwright's config reads it, and neither Node nor Playwright strips types
// under `node_modules`, where they are. The scripts that do import them run
// under `tsx`.

import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Files' port for the suite, and the stub's: their own, 202 above Files'
 * `sst dev` port, past the platform's e2e (5273 to 5284) and Holidays',
 * Entities', Time's and Track's (5380 to 5387), so the suite runs alongside
 * `npm run dev`, `npm run dev:isolated` and every other e2e.
 */
export const filesPort = 5388;
export const stubPort = 5389;

/**
 * Files in Isolation, at its own hostname, as `dev:isolated` runs it.
 * Browsers resolve `*.localhost` themselves; Node can't, so the suite waits
 * on the server at plain `localhost`, at a static asset, since Isolation
 * redirects its pages to its own hostname.
 */
export const filesUrl = `http://files.poc.localhost:${filesPort}`;
export const filesReadyUrl = `http://localhost:${filesPort}/favicon.ico`;

/** The stub, standing in for Auth0's domain. */
export const stubHost = `localhost:${stubPort}`;
export const stubUrl = `https://${stubHost}`;

/** Files' Auth0 client at the stub, in `FilesAuth`'s shape. */
export const filesClient = {
  clientId: "poc-e2e-files",
  clientSecret: "poc-e2e-files-secret",
  cookieSecret: "poc-e2e-files-cookie-secret-long-enough-to-encrypt-it",
};

/** The Shell's client id, which the `Auth0` link carries. */
export const shellClientId = "poc-e2e-shell";

/**
 * The stub's Users, who sign in without a password: alice is an
 * Administrator, in the suite's FGA store, in no Operations team, olivia a
 * member of `operationsTeam` and `otherTeam`, oliver the Worker she sends to, paula a Payroll
 * manager of `otherRecipient`, pat a member of `overseasProvider`, and will in nobody's records, so he may not
 * use Files. Keyed by id, their ID tokens' `sub`. FGA alone decides who
 * may use Files, and the Isolated navigation.
 */
export const users = {
  alice: { name: "Alice Martin", email: "alice@example.com" },
  olivia: { name: "Olivia Marsh", email: "olivia@example.com" },
  oliver: { name: "Oliver Bennett", email: "oliverbennett@recipher.co.uk" },
  paula: { name: "Paula Grant", email: "paulagrant@recipher.co.uk" },
  pat: { name: "Pat Nolan", email: "pat@liffey.example" },
  will: { name: "Will Turner", email: "will@example.com" },
} as const;

/** olivia's Operations team, one Files seeds (`db/seeded-copies.ts`). */
export const operationsTeam = {
  id: "01KJ4M8Z2B3W5Q6R7T8V9TM001",
  name: "UK Payroll Team",
};

/** Her other one, whose only Legal Entity's payroll `refusedProvider` runs. */
export const otherTeam = { id: "01KJ4M8Z2B3W5Q6R7T8V9TM003" };

/** Whom olivia sends to: a Worker Files seeds, whose own files FGA says they open. */
export const recipient = {
  id: "01KT5CF9004YBANAWJE00T6GBK",
  name: "Oliver Bennett",
  email: "oliverbennett@recipher.co.uk",
};

/**
 * Whom `sendTextFile` sends to instead, an Account Files seeds: `send.spec.ts`
 * is warned that nothing was ever sent to `recipient`, whatever runs beside it.
 */
export const otherRecipient = {
  id: "01KH2DJ200SHCYE5YWRWCEN6CD",
  name: "Acme Construction",
};

/**
 * A Payroll provider abroad that Files seeds with an Overseas basis in force,
 * and one with none, each with a Legal Entity it's Connected to.
 */
export const overseasProvider = {
  id: "01KJ4M8Z2B3W5Q6R7T8V9PP004",
  name: "Liffey Payroll Bureau",
  legalEntity: "Acme Construction Ireland Ltd",
};
export const refusedProvider = {
  name: "Recipher Payroll NL",
  legalEntity: "Recipher B.V.",
};

export type UserName = keyof typeof users;

/** The suite's own database, beside Files' dev one. */
export const e2eDatabase = "files_e2e";

/**
 * Files' connection to it, as `files_app` on the local container: the
 * `FilesDatabase` link's properties. `@poc/db/local`'s `appConnection`,
 * which `database.ts` checks it against, as `sst dev`'s link has them.
 */
export const e2eConnection = {
  host: "localhost",
  port: 5433,
  database: e2eDatabase,
  user: "files_app",
  password: "files_app",
  ssl: false,
};

/** The same as `files_erasure`: the `FilesErasureDatabase` link's properties. */
export const e2eErasureConnection = {
  ...e2eConnection,
  user: "files_erasure",
  password: "files_erasure",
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
export const fgaStore = "files-e2e";

/**
 * Where `e2e/fga.ts` writes the store's `FilesFga` link properties (its
 * API URL, store id and model id), for Playwright's config to hand Files.
 * Git-ignored: a fresh Postgres volume gives the store a new id.
 */
export const fgaFile = fileURLToPath(new URL("./.fga.json", import.meta.url));

/** Stands in for an `sst.Linkable`'s link: `Resource.<Name>` reads this. */
export function link(properties: object) {
  return JSON.stringify({ ...properties, type: "sst.sst.Linkable" });
}

/**
 * The topic prefix Files's Nudges go under at the stub's broker, as
 * `poc/<stage>`, in the `Nudges` link Playwright's config hands Files.
 */
export const nudgesTopicPrefix = "poc/files-e2e";

/**
 * What Files's server needs to publish its Events to the stub's Bus: the
 * platform's `Bus` link, EventBridge's endpoint at the stub, which ignores
 * the dummy credentials' signature, and trust in its self-signed
 * certificate.
 */
export const stubBusEnv = {
  SST_RESOURCE_Bus: JSON.stringify({
    name: "poc-files-e2e-Bus",
    arn: "arn:aws:events:eu-west-2:000000000000:event-bus/poc-files-e2e-Bus",
    type: "sst.aws.Bus",
  }),
  AWS_ENDPOINT_URL_EVENTBRIDGE: stubUrl,
  AWS_REGION: "eu-west-2",
  AWS_ACCESS_KEY_ID: "e2e",
  AWS_SECRET_ACCESS_KEY: "e2e",
  NODE_EXTRA_CA_CERTS: certificateFile,
};
