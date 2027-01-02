// What Payroll's e2e server and its stub agree on: ports, URLs, Payroll's
// client at the stub and the stub's Users. Imports no vendored `@poc/*`:
// Playwright's config reads it, and neither Node nor Playwright strips types
// under `node_modules`, where they are. The scripts that do import them run
// under `tsx`.

import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Payroll's port for the suite, and the stub's: their own, past
 * the platform's e2e (5273 to 5284) and the other External Apps' (5380 to
 * 5389), so the suite runs alongside `npm run dev`, `npm run dev:isolated` and every
 * other e2e.
 */
export const payrollPort = 5390;
export const stubPort = 5391;

/**
 * Payroll in Isolation, at its own hostname, as `dev:isolated` runs it.
 * Browsers resolve `*.localhost` themselves; Node can't, so the suite waits
 * on the server at plain `localhost`, at a static asset, since Isolation
 * redirects its pages to its own hostname.
 */
export const payrollUrl = `http://payroll.poc.localhost:${payrollPort}`;
export const payrollReadyUrl = `http://localhost:${payrollPort}/favicon.ico`;

/** The stub, standing in for Auth0's domain. */
export const stubHost = `localhost:${stubPort}`;
export const stubUrl = `https://${stubHost}`;

/** Payroll's Auth0 client at the stub, in `PayrollAuth`'s shape. */
export const payrollClient = {
  clientId: "poc-e2e-payroll",
  clientSecret: "poc-e2e-payroll-secret",
  cookieSecret: "poc-e2e-payroll-cookie-secret-long-enough-to-encrypt-it",
};

/** The Shell's client id, which the `Auth0` link carries. */
export const shellClientId = "poc-e2e-shell";

/**
 * The stub's Users, who sign in without a password: alice is an
 * Administrator, in the suite's FGA store, paula a Payroll manager of Acme
 * Construction (`payrollManagerOf`), and will a Worker, who may not
 * view Payroll. Keyed by id, their ID tokens' `sub`. FGA
 * alone decides who may use Payroll, and the Isolated navigation.
 */
export const users = {
  alice: { name: "Alice Martin", email: "alice@example.com" },
  paula: { name: "Paula Grant", email: "paula@example.com" },
  will: { name: "Will Turner", email: "will@example.com" },
} as const;

export type UserName = keyof typeof users;

/**
 * The seeded Account whose Payroll manager paula is, in the suite's FGA
 * store as the Account App would write it (ADR 0062).
 */
export const payrollManagerOf = { id: "01KH2DJ200SHCYE5YWRWCEN6CD" };

/** The old application's address, which the suite never follows. */
export const oldPayroll = "https://old-payroll.example/";

/** The suite's own database, beside Payroll's dev one. */
export const e2eDatabase = "payroll_e2e";

/**
 * Payroll's connection to it, as `payroll_app` on the local container: the
 * `PayrollDatabase` link's properties. `@poc/db/local`'s `appConnection`,
 * which `database.ts` checks it against, as `sst dev`'s link has them.
 */
export const e2eConnection = {
  host: "localhost",
  port: 5433,
  database: e2eDatabase,
  user: "payroll_app",
  password: "payroll_app",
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
export const fgaStore = "payroll-e2e";

/**
 * Where `e2e/fga.ts` writes the store's `PayrollFga` link properties (its
 * API URL, store id and model id), for Playwright's config to hand Payroll.
 * Git-ignored: a fresh Postgres volume gives the store a new id.
 */
export const fgaFile = fileURLToPath(new URL("./.fga.json", import.meta.url));
