import { createDb } from "../create-db.ts";
import { migrate, type Migrations } from "../migrate.ts";
import { runSeed, type Seed } from "../seed.ts";
import { appConnection, ownerConnection } from "./constants.ts";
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
}

const usage =
  "Usage: up | down [-v] | migrate | migrate:down | seed | reset | types [--verify]";

async function withOwner(
  app: string,
  fn: (db: ReturnType<typeof createDb>) => Promise<void>,
): Promise<void> {
  const db = createDb(ownerConnection(app), { max: 1 });
  try {
    await fn(db);
  } finally {
    await db.destroy();
  }
}

async function runMigrate(
  { app, migrations }: LocalApp,
  direction: "latest" | "down",
): Promise<void> {
  await withOwner(app, async (db) => {
    const { migration } = await migrate(db, {
      app,
      appPassword: appConnection(app).password,
      migrations,
      direction,
    });
    console.log(`${app}: migrated to ${migration ?? "nothing"}`);
  });
}

async function runSeedScript({ app, seed }: LocalApp): Promise<void> {
  await withOwner(app, (db) => runSeed(db, seed));
  console.log(`${app}: seeded`);
}

/**
 * Runs one `db:*` script for an App against the local container, with the
 * committed local credentials.
 */
export async function runScript(
  local: LocalApp,
  [command, ...args]: string[],
): Promise<void> {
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
      await asSuperuser((client) => dropDatabase(client, local.app));
      await provision(local.app);
      await runMigrate(local, "latest");
      return runSeedScript(local);
    case "types":
      return generateTypes({
        ...local.types,
        migrations: local.migrations,
        verify: args.includes("--verify"),
      });
    default:
      throw new Error(usage);
  }
}
