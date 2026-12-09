// The reconcile (ADR 0034), as the root's `npm run fga:reconcile -- --stage
// <stage> --worker-port <port> --account-port <port>`: puts a stage's FGA
// store back in line with the Apps' databases after drift, as its `deploy`
// client, whose credentials `sst shell` gives as the `FgaDeploy` link. It
// reaches each App's cluster through a Session Manager tunnel to a local
// port, as `<app>_app`. Nothing schedules it.

import { OpenFgaClient } from "@openfga/sdk";
import { type Connection, createDb } from "@poc/db";

import { clientCredentials } from "../client.ts";
import { openFgaAdmin } from "../local/openfga.ts";
import type { TupleSource } from "../server/outbox.ts";
import { reconcileTuples, type TupleStore } from "../server/reconcile.ts";
import { tupleWriter } from "../server/writer.ts";
import { deployLink } from "./administrator.ts";
import type { FgaDeployLink } from "./index.ts";
import { rerunInShell } from "./shell.ts";

/** An App whose records have tuples, and what its drains know of them. */
export interface ReconciledApp {
  /** Its slug, as in `--<app>-port` and its `<App>Database` link. */
  app: string;
  source: TupleSource<unknown, unknown>;
}

const usage = (apps: string[]) =>
  `Usage: npm run fga:reconcile -- --stage <stage> ${apps.map((app) => `--${app}-port <port>`).join(" ")}`;

/**
 * The stage, and the local port each App's tunnel listens on. Throws on no
 * stage, an App without a port, or anything else.
 */
export function reconcileArgs(
  args: string[],
  apps: string[],
): { stage: string; ports: Record<string, number> } {
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const [flag, inline] = arg.split(/=(.*)/s, 2);
    if (!flag.startsWith("--")) {
      throw new Error(`Unknown argument ${arg}. ${usage(apps)}`);
    }
    values.set(flag, inline ?? args[++i] ?? "");
  }
  const stage = values.get("--stage");
  if (!stage) throw new Error(`No --stage. ${usage(apps)}`);
  const ports: Record<string, number> = {};
  for (const app of apps) {
    const flag = `--${app}-port`;
    const port = Number(values.get(flag));
    if (!Number.isInteger(port) || port <= 0) {
      throw new Error(
        `No ${flag}: the local port of a tunnel to ${app}'s cluster. ${usage(apps)}`,
      );
    }
    ports[app] = port;
  }
  const known = new Set(["--stage", ...apps.map((app) => `--${app}-port`)]);
  for (const flag of values.keys()) {
    if (!known.has(flag)) {
      throw new Error(`Unknown argument ${flag}. ${usage(apps)}`);
    }
  }
  return { stage, ports };
}

/**
 * The App's database, as its `<App>Database` link (from `sst shell`) says,
 * but through a tunnel on `port` on this machine, over TLS without
 * verifying (the certificate names the cluster's host, not `localhost`).
 */
export function tunnelledDatabase(
  env: Record<string, string | undefined>,
  app: string,
  port: number,
): Connection {
  const name = `${app[0].toUpperCase()}${app.slice(1)}Database`;
  const value = env[`SST_RESOURCE_${name}`];
  if (!value) throw new Error(`The stage has no ${name} link.`);
  const { database, user, password } = JSON.parse(value) as Connection;
  return {
    host: "localhost",
    port,
    database,
    user,
    password,
    ssl: "no-verify",
  };
}

/**
 * The store, as the `deploy` client: Reads every page, writes 40 tuples a
 * request.
 */
export function deployStore({
  apiUrl,
  storeId,
  credentials,
}: FgaDeployLink): TupleStore {
  const admin = openFgaAdmin(apiUrl, credentials);
  const writer = tupleWriter(
    new OpenFgaClient({
      apiUrl,
      storeId,
      credentials: clientCredentials(apiUrl, credentials),
    }),
  );
  return {
    read: (filter) => admin.read(storeId, filter),
    write: (changes) => writer.write(changes),
  };
}

/** Marks the run inside `sst shell`, so it doesn't start another. */
const inShell = "POC_FGA_RECONCILE_SHELL";

/**
 * Runs the reconcile with `args`: outside `sst shell`, runs `script` (the
 * script calling this) again inside the stage's; inside, reconciles each
 * App in turn, logging what it did.
 */
export async function reconcile(
  args: string[],
  apps: ReconciledApp[],
  {
    script,
    env = process.env,
  }: { script: string; env?: Record<string, string | undefined> },
): Promise<void> {
  const { stage, ports } = reconcileArgs(
    args,
    apps.map(({ app }) => app),
  );
  if (!env[inShell]) {
    rerunInShell(stage, inShell, script, args);
    return;
  }
  const store = deployStore(deployLink(env, stage));
  for (const { app, source } of apps) {
    // A paused cluster takes about 15 s to resume.
    const db = createDb<unknown>(tunnelledDatabase(env, app, ports[app]), {
      max: 1,
      connectionTimeoutMillis: 60_000,
    });
    try {
      const { records, removed } = await reconcileTuples(db, store, source);
      console.log(
        `FGA ${stage}: wrote ${records} ${app} records' tuples again, and removed ${removed} Users' app:${app} membership`,
      );
    } finally {
      await db.destroy();
    }
  }
}
