import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";

/** Where and as whom to connect. */
export interface Connection {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

/**
 * `date` (OID 1082) stays the `'YYYY-MM-DD'` string Postgres sends, rather
 * than becoming a `Date` at local midnight. `timestamptz` is still a `Date`.
 */
const types: pg.CustomTypesConfig = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    oid === pg.types.builtins.DATE
      ? (value: string) => value
      : pg.types.getTypeParser(
          oid,
          format,
        )) as pg.CustomTypesConfig["getTypeParser"],
};

/**
 * A Kysely over a `pg` pool, with camelCase names in TypeScript and
 * snake_case in the database.
 */
export function createDb<DB>(
  connection: Connection,
  { max = 3 }: { max?: number } = {},
): Kysely<DB> {
  const pool = new pg.Pool({
    ...connection,
    max,
    connectionTimeoutMillis: 20_000,
    types,
  });
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
    plugins: [new CamelCasePlugin()],
  });
}
