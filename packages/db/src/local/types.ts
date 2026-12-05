import { readFile, writeFile } from "node:fs/promises";

import { PGlite } from "@electric-sql/pglite";
import { Kysely, PGliteDialect } from "kysely";
import { Migrator } from "kysely/migration";
import { generate, PostgresDialect } from "kysely-codegen";
import { format, resolveConfig } from "prettier";

import type { Migrations } from "../migrate.ts";

export interface TypesOptions {
  migrations: Migrations;
  /** The App's committed `types.ts`. */
  outFile: string;
  /** Column types to use instead of the generated ones, such as `{ "workers.status": "WorkerStatus" }`. */
  columns?: Record<string, string>;
  /** Where the overrides' types come from, such as `{ WorkerStatus: "./values.ts#WorkerStatus" }`. */
  imports?: Record<string, string>;
  /** Check `outFile` is up to date instead of writing it. */
  verify?: boolean;
}

/**
 * Generates an App's `Database` types from its migrations, run in an
 * in-memory PGlite, so it needs no Docker. With `verify`, throws if the
 * committed file differs.
 */
export async function generateTypes({
  migrations,
  outFile,
  columns = {},
  imports = {},
  verify = false,
}: TypesOptions): Promise<void> {
  const db = new Kysely({
    dialect: new PGliteDialect({ pglite: () => new PGlite() }),
  });
  let output: string;
  try {
    const { error } = await new Migrator({
      db,
      provider: { getMigrations: async () => migrations },
    }).migrateToLatest();
    if (error) throw error;

    output = await generate({
      db,
      dialect: new PostgresDialect({ dateParser: "string" }),
      camelCase: true,
      overrides: { columns },
      customImports: imports,
      runtimeEnums: false,
      outFile: null,
    });
  } finally {
    await db.destroy();
  }

  const formatted = await format(output, {
    ...(await resolveConfig(outFile)),
    filepath: outFile,
  });

  if (!verify) {
    await writeFile(outFile, formatted);
    return;
  }
  const committed = await readFile(outFile, "utf8").catch(() => "");
  if (committed !== formatted) {
    throw new Error(
      `${outFile} doesn't match the migrations. Run \`npm run db:types\` to regenerate it.`,
    );
  }
}
