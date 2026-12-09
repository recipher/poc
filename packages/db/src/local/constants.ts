import { appRole } from "../app-role.ts";
import type { Connection } from "../create-db.ts";

export { appRole };

/** The local container's host port: not 5432, to keep clear of any other Postgres. */
export const PORT = 5433;

export const HOST = "localhost";

/**
 * DynamoDB Local's host port, in the same Compose file: not 8000, to keep
 * clear of any other DynamoDB Local.
 */
export const DYNAMODB_PORT = 8100;

/** DynamoDB Local's endpoint, for an SDK client's `endpoint`. */
export const DYNAMODB_ENDPOINT = `http://${HOST}:${DYNAMODB_PORT}`;

/** The container's superuser, as `compose.yaml` sets it. */
export const SUPERUSER = { user: "postgres", password: "postgres" };

/**
 * The App's owner role, which owns its databases, migrates and seeds them.
 * Locally its password is its name.
 */
export function ownerConnection(app: string, database = app): Connection {
  return { host: HOST, port: PORT, database, user: app, password: app };
}

/** The read-only `<app>_app` role the App connects as. Locally its password is its name. */
export function appConnection(app: string, database = app): Connection {
  const role = appRole(app);
  return { host: HOST, port: PORT, database, user: role, password: role };
}

/**
 * Any other role of the App's, such as a delete role (`service_retention`).
 * Locally its password is its name.
 */
export function roleConnection(role: string, database: string): Connection {
  return { host: HOST, port: PORT, database, user: role, password: role };
}

/** The container has no TLS, so `pg` takes this as it is. */
export function superuserConnection(
  database = "postgres",
): Omit<Connection, "ssl"> {
  return { host: HOST, port: PORT, database, ...SUPERUSER };
}
