// What Track's e2e server and its stub agree on: ports, URLs, Track's
// client at the stub and the stub's Users. Imports no vendored `@poc/*`:
// Playwright's config reads it, and neither Node nor Playwright strips types
// under `node_modules`, where they are. The scripts that do import them run
// under `tsx`.

import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Track's port for the suite, and the stub's: their own, 202 above Track's
 * `sst dev` port, past the platform's e2e (5273 to 5284), Holidays' (5380
 * and 5381), Entities' (5382 and 5383) and Time's (5384 and 5385), so the
 * suite runs alongside `npm run dev`, `npm run dev:isolated` and every
 * other e2e.
 */
export const trackPort = 5386;
export const stubPort = 5387;

/**
 * Track in Isolation, at its own hostname, as `dev:isolated` runs it.
 * Browsers resolve `*.localhost` themselves; Node can't, so the suite waits
 * on the server at plain `localhost`, at a static asset, since Isolation
 * redirects its pages to its own hostname.
 */
export const trackUrl = `http://track.poc.localhost:${trackPort}`;
export const trackReadyUrl = `http://localhost:${trackPort}/favicon.ico`;

/** The stub, standing in for Auth0's domain. */
export const stubHost = `localhost:${stubPort}`;
export const stubUrl = `https://${stubHost}`;

/** Track's Auth0 client at the stub, in `TrackAuth`'s shape. */
export const trackClient = {
  clientId: "poc-e2e-track",
  clientSecret: "poc-e2e-track-secret",
  cookieSecret: "poc-e2e-track-cookie-secret-long-enough-to-encrypt-it",
};

/** The Shell's client id, which the `Auth0` link carries. */
export const shellClientId = "poc-e2e-shell";

/**
 * The stub's Users, who sign in without a password: alice is an
 * Administrator, in the suite's FGA store, paula a Payroll manager of Acme
 * Construction (`payrollManagerOf`), adam in an Account team that covers it
 * (ADR 0123), and will a Worker, who may view neither Entities nor Track.
 * Keyed by id, their ID tokens' `sub`. FGA alone decides who may use Track,
 * and the Isolated navigation.
 */
export const users = {
  alice: { name: "Alice Martin", email: "alice@example.com" },
  paula: { name: "Paula Grant", email: "paula@example.com" },
  adam: { name: "Adam Frost", email: "adam@example.com" },
  will: { name: "Will Turner", email: "will@example.com" },
} as const;

export type UserName = keyof typeof users;

/**
 * The seeded Account whose Payroll manager paula is, in the suite's FGA
 * store as the Account App would write it (ADR 0062).
 */
export const payrollManagerOf = {
  id: "01KH2DJ200SHCYE5YWRWCEN6CD",
  name: "Acme Construction",
  country: "GB",
  region: "GB-ENG",
};

/**
 * The Pay run every run starts with: Acme Construction's, of a Schedule
 * `e2e/database.ts` announces through `receive`, its Milestones in order.
 */
export const announced = {
  legalEntity: {
    id: "01KH2DJ200SHCYE5YWRWCEN6NT",
    name: "Acme Construction Ltd",
  },
  payGroup: {
    id: "01KH2DJ200SHCYE5YWRWCEN6PG",
    name: "Acme Construction payroll",
  },
  schedule: { id: "01KH2DJ200SHCYE5YWRWCEN6SC" },
  milestones: ["Inputs due", "Payroll approved", "Pay date"],
} as const;

/** The suite's own database, beside Track's dev one. */
export const e2eDatabase = "track_e2e";

/**
 * Track's connection to it, as `track_app` on the local container: the
 * `TrackDatabase` link's properties. `@poc/db/local`'s `appConnection`,
 * which `database.ts` checks it against, as `sst dev`'s link has them.
 */
export const e2eConnection = {
  host: "localhost",
  port: 5433,
  database: e2eDatabase,
  user: "track_app",
  password: "track_app",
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
export const fgaStore = "track-e2e";

/**
 * Where `e2e/fga.ts` writes the store's `TrackFga` link properties (its
 * API URL, store id and model id), for Playwright's config to hand Track.
 * Git-ignored: a fresh Postgres volume gives the store a new id.
 */
export const fgaFile = fileURLToPath(new URL("./.fga.json", import.meta.url));

/** Stands in for an `sst.Linkable`'s link: `Resource.<Name>` reads this. */
export function link(properties: object) {
  return JSON.stringify({ ...properties, type: "sst.sst.Linkable" });
}

/**
 * The topic prefix Track's Nudges go under at the stub's broker, as
 * `poc/<stage>`, in the `Nudges` link Playwright's config hands Track.
 */
export const nudgesTopicPrefix = "poc/track-e2e";

/**
 * What Track's server needs to publish its Events to the stub's Bus: the
 * platform's `Bus` link, EventBridge's endpoint at the stub, which ignores
 * the dummy credentials' signature, and trust in its self-signed
 * certificate.
 */
export const stubBusEnv = {
  SST_RESOURCE_Bus: JSON.stringify({
    name: "poc-track-e2e-Bus",
    arn: "arn:aws:events:eu-west-2:000000000000:event-bus/poc-track-e2e-Bus",
    type: "sst.aws.Bus",
  }),
  AWS_ENDPOINT_URL_EVENTBRIDGE: stubUrl,
  AWS_REGION: "eu-west-2",
  AWS_ACCESS_KEY_ID: "e2e",
  AWS_SECRET_ACCESS_KEY: "e2e",
  NODE_EXTRA_CA_CERTS: certificateFile,
};

/**
 * The Pay run `database.ts` makes, from a Live Schedule as Entities
 * announces it: its Pay group's name, and its Milestones' names, in order.
 */
export const seededPayRun = {
  payGroupName: "Acme monthly staff",
  milestones: ["Inputs due", "Payroll approved", "Pay date"],
} as const;
