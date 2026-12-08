// The stub's fake Auth0 Authentication API, for Settings' password link:
// the Change Password email (`POST /dbconnections/change_password`), which
// it records and never sends. Tests read what it was asked for at
// `GET /__test/password-emails`. In memory for the run, like the
// Management API's directory.

import { databaseConnection } from "@poc/auth/core/connection";

import { clients } from "./config.ts";

/** A Change Password email asked for: its request's body. */
export interface PasswordEmail {
  client_id: string;
  email: string;
  connection: string;
}

const passwordEmails: PasswordEmail[] = [];

/** The suite's clients' ids: Auth0 refuses a client it doesn't know. */
const clientIds = new Set(
  Object.values(clients).map(({ clientId }) => clientId),
);

/**
 * The stub's answer to an Authentication API call, or to a test's read of
 * the emails asked for, or `undefined` for any other request.
 */
export async function authentication(request: {
  method: string;
  path: string;
  body: () => Promise<unknown>;
}): Promise<{ status: number; type: string; body: string } | undefined> {
  if (request.method === "GET" && request.path === "/__test/password-emails") {
    return {
      status: 200,
      type: "application/json",
      body: JSON.stringify(passwordEmails),
    };
  }
  if (
    request.method !== "POST" ||
    request.path !== "/dbconnections/change_password"
  ) {
    return undefined;
  }
  const body = (await request.body()) as Partial<PasswordEmail>;
  if (
    typeof body.email !== "string" ||
    !clientIds.has(body.client_id ?? "") ||
    body.connection !== databaseConnection
  ) {
    return {
      status: 400,
      type: "application/json",
      body: JSON.stringify({ error: "bad.request" }),
    };
  }
  passwordEmails.push({
    client_id: body.client_id!,
    email: body.email,
    connection: body.connection,
  });
  // Auth0 answers in plain text, whether or not the email has a User.
  return {
    status: 200,
    type: "text/plain",
    body: "We've just sent you an email to reset your password.",
  };
}
