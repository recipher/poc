import { up } from "@poc/db/local";

/**
 * Brings the local containers up, DynamoDB Local among them, for the route
 * tests. Each test file makes its own table (`localTable()`).
 */
export default async function setup() {
  await up();
}
