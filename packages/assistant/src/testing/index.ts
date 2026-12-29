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
 * Per-file DynamoDB Local table (call at top level; await `ready` in `beforeAll`).
 * Defaults `now` to epoch 0 so Conversations never expire unless a test opts in.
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
    ready,
    store: dynamoConversationStore(client, tableName, { now }),
  };
}

interface SigningIn {
  sid?: string;
  impersonator?: User;
  credential?: IssuedCredential | ((app: string) => IssuedCredential);
}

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
