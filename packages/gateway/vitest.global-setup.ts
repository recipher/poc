import { up } from "@poc/db/local";

/**
 * Brings the local containers up, DynamoDB Local among them, for the call
 * limit's tests.
 */
export default async function setup() {
  await up();
}
