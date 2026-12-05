import { migratorHandler } from "@poc/db/migrator";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/** `AccountMigrator`, invoked on every deploy (ADR 0012). */
export const handler = migratorHandler({ app: "account", migrations, seed });
