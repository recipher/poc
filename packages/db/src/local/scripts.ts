import type { Kysely } from "kysely";

import { createDb } from "../create-db.ts";
import type { DeleteRole } from "../delete-role.ts";
import { migrate, type Migrations } from "../migrate.ts";
import { runSeed, type Seed } from "../seed.ts";
import { appConnection, ownerConnection } from "./constants.ts";
import { localDeleteRoles } from "./delete-roles.ts";
import { down, up } from "./docker.ts";
import { asSuperuser, dropDatabase, provision } from "./provision.ts";
import { generateTypes, type TypesOptions } from "./types.ts";

export interface LocalApp {
  app: string;
  migrations: Migrations;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each App's seed has its own Database type.
  seed: Seed<any>;
  types: Omit<TypesOptions, "migrations" | "verify">;
  deleteRoles?: DeleteRole[];
  /**
   * Drains what migrating or seeding the local database `database` left
   * for others, as its owner: for an App that writes FGA tuples, its tuple
   * outbox, to the local OpenFGA's store for that database (ADR 0034).
   * `db:migrate`, `db:seed` and `recreateDatabase` (`db:reset`, e2e) run
   * it; the test harness's templates never do. A failure throws.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each App's seed has its own Database type.
  drain?: (db: Kysely<any>, database: string) => Promise<void>;
}

const usage =
  "Usage: up | down [-v] | migrate | migrate:down | seed | reset | types [--verify]";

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

type AppDatabase = Pick<
  LocalApp,
  "app" | "migrations" | "seed" | "deleteRoles" | "drain"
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
  { app, migrations, deleteRoles, drain }: AppDatabase,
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
    if (direction === "latest") await drained(db, database, drain);
  });
}

async function runSeedScript(
  { app, seed, drain }: AppDatabase,
  database = app,
): Promise<void> {
  await withOwner(app, database, async (db) => {
    await runSeed(db, seed);
    console.log(`${database}: seeded`);
    await drained(db, database, drain);
  });
}

async function drained(
  db: ReturnType<typeof createDb>,
  database: string,
  drain: LocalApp["drain"],
): Promise<void> {
  if (!drain) return;
  await drain(db, database);
  console.log(`${database}: drained`);
}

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
  // Drained once, after the seed.
  await runMigrate({ ...local, drain: undefined }, "latest", database);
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
