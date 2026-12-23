import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";

/** Where and as whom to connect. */
export interface Connection {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  /**
   * Whether to connect over TLS and verify the server's certificate. Aurora
   * Postgres 17 refuses connections without it; the local container has no
   * TLS. On Lambda, the RDS certificates need `NODE_EXTRA_CA_CERTS`.
   * `"no-verify"` connects over TLS without verifying, as through a
   * Session Manager tunnel, where the certificate names the cluster's host,
   * not `localhost` (psql's `sslmode=require`).
   */
  ssl?: boolean | "no-verify";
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
 * snake_case in the database. A connection waits 25 s by default: a paused
 * cluster has taken 22 s to resume, and the App's server times out at 30.
 */
export function createDb<DB>(
  connection: Connection,
  {
    max = 3,
    connectionTimeoutMillis = 25_000,
  }: { max?: number; connectionTimeoutMillis?: number } = {},
): Kysely<DB> {
  const { host, port, database, user, password, ssl = false } = connection;
  const pool = new pg.Pool({
    host,
    port,
    database,
    user,
    password,
    ssl: ssl === "no-verify" ? { rejectUnauthorized: false } : ssl,
    max,
    connectionTimeoutMillis,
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
