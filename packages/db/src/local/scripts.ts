import { createDb } from "../create-db.ts";
import type { DeleteRole } from "../delete-role.ts";
import { migrate, type Migrations } from "../migrate.ts";
import { runSeed, type Seed } from "../seed.ts";
import { appConnection, ownerConnection } from "./constants.ts";
import { localDeleteRoles } from "./delete-roles.ts";
import { down, up } from "./docker.ts";
import { asSuperuser, dropDatabase, provision } from "./provision.ts";
import { generateTypes, type TypesOptions } from "./types.ts";

/** What an App's `db/scripts.ts` passes to `runScript`. */
export interface LocalApp {
  /** The App's name: its owner role's and its database's. */
  app: string;
  migrations: Migrations;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each App's seed has its own Database type.
  seed: Seed<any>;
  types: Omit<TypesOptions, "migrations" | "verify">;
  /** The App's delete roles, if any, such as Service's `service_retention`. */
  deleteRoles?: DeleteRole[];
}

const usage =
  "Usage: up | down [-v] | migrate | migrate:down | seed | reset | types [--verify]";

/** Each command, and the only arguments it takes. */
const allowedArguments = {
  up: [],
  down: ["-v"],
  migrate: [],
  "migrate:down": [],
  seed: [],
  reset: [],
  types: ["--verify"],
} satisfies Record<string, string[]>;

type Command = keyof typeof allowedArguments;

/** An App's database: what migrates and seeds it. */
type AppDatabase = Pick<
  LocalApp,
  "app" | "migrations" | "seed" | "deleteRoles"
>;

async function withOwner(
  app: string,
  database: string,
  fn: (db: ReturnType<typeof createDb>) => Promise<void>,
): Promise<void> {
  const db = createDb(ownerConnection(app, database), { max: 1 });
  try {
    await fn(db);
  } finally {
    await db.destroy();
  }
}

async function runMigrate(
  { app, migrations, deleteRoles }: AppDatabase,
  direction: "latest" | "down",
  database = app,
): Promise<void> {
  await withOwner(app, database, async (db) => {
    const { migration } = await migrate(db, {
      app,
      appPassword: appConnection(app).password,
      migrations,
      direction,
      deleteRoles: localDeleteRoles(deleteRoles),
    });
    console.log(`${database}: migrated to ${migration ?? "nothing"}`);
  });
}

async function runSeedScript(
  { app, seed }: AppDatabase,
  database = app,
): Promise<void> {
  await withOwner(app, database, (db) => runSeed(db, seed));
  console.log(`${database}: seeded`);
}

/**
 * Drops one of an App's local databases, closing anything connected to it,
 * then creates it again for the App's owner role, migrates and seeds it.
 * The App's database by default; e2e passes its own, such as `worker_e2e`.
 * Provisions the App's roles first.
 */
export async function recreateDatabase(
  local: AppDatabase,
  database = local.app,
): Promise<void> {
  await provision(local.app);
  await asSuperuser(async (client) => {
    await dropDatabase(client, database);
    await client.query(
      `create database ${client.escapeIdentifier(database)} owner ${client.escapeIdentifier(local.app)}`,
    );
  });
  await runMigrate(local, "latest", database);
  await runSeedScript(local, database);
}

/**
 * Reads a `db:*` script's command line, rejecting an unknown command or any
 * argument the command doesn't take. Stray arguments mean the caller expected
 * something else to happen: `sst dev` runs a DevCommand without a shell, so
 * `npm run db:up && npm run db:migrate` once reached `up` as arguments, and
 * only `up` ran.
 */
export function parseScript([command, ...args]: string[]): {
  command: Command;
  args: string[];
} {
  if (!command || !Object.hasOwn(allowedArguments, command)) {
    throw new Error(usage);
  }
  const allowed: readonly string[] = allowedArguments[command as Command];
  const unexpected = args.filter((arg) => !allowed.includes(arg));
  if (unexpected.length > 0) {
    throw new Error(
      `Unexpected arguments to ${command}: ${unexpected.join(" ")}\n${usage}`,
    );
  }
  return { command: command as Command, args };
}

/**
 * Runs one `db:*` script for an App against the local container, with the
 * committed local credentials.
 */
export async function runScript(
  local: LocalApp,
  argv: string[],
): Promise<void> {
  const { command, args } = parseScript(argv);
  switch (command) {
    case "up":
      await up();
      await provision(local.app);
      return;
    case "down":
      return down(args);
    case "migrate":
      return runMigrate(local, "latest");
    case "migrate:down":
      return runMigrate(local, "down");
    case "seed":
      return runSeedScript(local);
    case "reset":
      return recreateDatabase(local);
    case "types":
      return generateTypes({
        ...local.types,
        migrations: local.migrations,
        verify: args.includes("--verify"),
      });
  }
}
