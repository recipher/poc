import { DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import {
  credentialContext,
  impersonationContext,
  type IssuedCredential,
  sidContext,
  type User,
  userContext,
} from "@poc/auth/react-router.server";
import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";
import { RouterContextProvider } from "react-router";
import { afterAll } from "vitest";

import { dynamoClient } from "../server/client.ts";
import { dynamoConversationStore } from "../server/store.ts";
import { createLocalTable } from "../server/table.ts";

export { fakeModel, type FakeModel } from "../server/fake-model.ts";

/**
 * A fresh Assistant table in DynamoDB Local for this test file, and the
 * store on it, deleted after the file's tests. Call it at the top level of
 * the file; DynamoDB Local must be up (the package's global setup does it).
 * `now` is the store's clock, which it tells a Conversation past its days
 * by: left out, nothing is, whatever dates a test's own clock gives.
 */
export function localTable({
  now = () => new Date(0),
}: { now?: () => Date } = {}) {
  const tableName = `assistant-test-${crypto.randomUUID()}`;
  const client = dynamoClient(DYNAMODB_ENDPOINT);
  const ready = createLocalTable(client, tableName);
  afterAll(async () => {
    await ready;
    await client.send(new DeleteTableCommand({ TableName: tableName }));
    client.destroy();
  });
  return {
    tableName,
    client,
    /** Waits for the table to exist: `await` it in a `beforeAll`. */
    ready,
    store: dynamoConversationStore(client, tableName, { now }),
  };
}

/** What {@link signedIn} signs a User in with, besides the User. */
interface SigningIn {
  /** Their Session's `sid`: `sid-1` unless given. */
  sid?: string;
  /** Who is Impersonating them, if anyone. */
  impersonator?: User;
  /**
   * The credential each App is asked with: unless given, `<app>-credential`,
   * the same every time. One credential for every App, or a function of
   * the App.
   */
  credential?: IssuedCredential | ((app: string) => IssuedCredential);
}

/**
 * The context the Shell's auth middleware leaves for `user`, signed in:
 * their Session's `sid`, the User, the Impersonation, if any, and how a
 * credential for an App is issued.
 */
export function signedIn(
  user: User,
  {
    sid = "sid-1",
    impersonator,
    credential = (app) => ({
      kind: "credential",
      credential: `${app}-credential`,
    }),
  }: SigningIn = {},
): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(sidContext, sid);
  context.set(userContext, user);
  context.set(impersonationContext, {
    offered: false,
    ...(impersonator && { impersonator }),
  });
  context.set(credentialContext, async (app) =>
    typeof credential === "function" ? credential(app) : credential,
  );
  return context;
}
