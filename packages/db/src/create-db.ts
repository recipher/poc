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
  const { host, port, database, user, password } = connection;
  const pool = new pg.Pool({
    host,
    port,
    database,
    user,
    password,
    max,
    connectionTimeoutMillis: 20_000,
    types,
  });
  // An idle connection the server closed, such as when e2e drops its
  // database `WITH (FORCE)` or an idle session times out: the pool drops it and
  // connects afresh for the next query. Unhandled, the event would end
  // the process.
  pool.on("error", () => {});
  return new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: {
        connect: () =>
          pool.connect().catch((error: unknown) => {
            throw local.has(host) && refused(error)
              ? new Error(
                  `Couldn't connect to the local Postgres at ${host}:${port}. Is the container up? Run \`npm run db:up\`.`,
                  { cause: error },
                )
              : error;
          }),
        end: () => pool.end(),
        options: pool.options,
      },
    }),
    plugins: [new CamelCasePlugin()],
  });
}

const local = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * Nothing listens there. `localhost` tries each of its addresses, and fails
 * with an `AggregateError` holding each one's error.
 */
function refused(error: unknown): boolean {
  const { code, errors } = error as { code?: string; errors?: unknown[] };
  return code === "ECONNREFUSED" || (errors ?? []).some(refused);
}
