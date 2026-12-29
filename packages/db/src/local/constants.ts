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

export const DYNAMODB_ENDPOINT = `http://${HOST}:${DYNAMODB_PORT}`;

export const SUPERUSER = { user: "postgres", password: "postgres" };

export function ownerConnection(app: string, database = app): Connection {
  return { host: HOST, port: PORT, database, user: app, password: app };
}

export function appConnection(app: string, database = app): Connection {
  const role = appRole(app);
  return { host: HOST, port: PORT, database, user: role, password: role };
}

export function roleConnection(role: string, database: string): Connection {
  return { host: HOST, port: PORT, database, user: role, password: role };
}

export function superuserConnection(
  database = "postgres",
): Omit<Connection, "ssl"> {
  return { host: HOST, port: PORT, database, ...SUPERUSER };
}
