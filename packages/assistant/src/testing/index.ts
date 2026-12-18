import { DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";
import { afterAll } from "vitest";

import { dynamoClient } from "../server/client.ts";
import { dynamoConversationStore } from "../server/store.ts";
import { createLocalTable } from "../server/table.ts";

export { fakeModel, type FakeModel } from "../server/fake-model.ts";

/**
 * A fresh Assistant table in DynamoDB Local for this test file, and the
 * store on it, deleted after the file's tests. Call it at the top level of
 * the file; DynamoDB Local must be up (the package's global setup does it).
 * `now` is the store's clock, which it tells a Conversation past its 90
 * days by: left out, nothing is, whatever dates a test's own clock gives.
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
