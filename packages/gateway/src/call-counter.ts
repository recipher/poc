import {
  CreateTableCommand,
  DynamoDBClient,
  ResourceInUseException,
  UpdateItemCommand,
  UpdateTimeToLiveCommand,
} from "@aws-sdk/client-dynamodb";

import { callsTable } from "./contract.ts";

/** Which counter on a `(sub, minute)` row is incremented. */
export type CountKind = "calls" | "requests";

/**
 * Counts one more call or request by the User `sub` in `minute`, the whole
 * minutes since the epoch, across the gateway's servers, and gives how many
 * that makes. Rejects when it can't.
 */
export type CallCounter = (
  sub: string,
  minute: number,
  kind?: CountKind,
) => Promise<number>;

/** How long a count is waited for, in ms: a call waits this much longer. */
const countWaitMs = 1000;

/**
 * A client for the table of counts. Given `endpoint`, it talks to DynamoDB
 * Local there, which ignores the dummy credentials.
 */
export function dynamoClient(endpoint?: string): DynamoDBClient {
  return new DynamoDBClient({
    maxAttempts: 2,
    ...(endpoint && {
      endpoint,
      region: "eu-west-2",
      credentials: { accessKeyId: "local", secretAccessKey: "local" },
    }),
  });
}

/**
 * Counts in the DynamoDB table `table`: one write adds and reads back, so
 * calls at once are each counted. It needs `dynamodb:UpdateItem` alone.
 */
export function dynamoCallCounter({
  client,
  table,
  waitMs = countWaitMs,
}: {
  client: DynamoDBClient;
  table: string;
  waitMs?: number;
}): CallCounter {
  return async (sub, minute, kind = "calls") => {
    const { Attributes } = await client.send(
      new UpdateItemCommand({
        TableName: table,
        Key: { sub: { S: sub }, minute: { N: String(minute) } },
        UpdateExpression: "ADD #kind :one SET expiresAt = :expiresAt",
        ExpressionAttributeNames: { "#kind": kind },
        ExpressionAttributeValues: {
          ":one": { N: "1" },
          // A minute past its end, in case the clocks differ.
          ":expiresAt": { N: String((minute + 2) * 60) },
        },
        ReturnValues: "UPDATED_NEW",
      }),
      { abortSignal: AbortSignal.timeout(waitMs) },
    );
    return Number(Attributes![kind].N);
  };
}

/**
 * Makes the table in DynamoDB Local, as `infra/gateway.ts` does on AWS,
 * unless it's there already.
 */
export async function createCallsTable(
  client: DynamoDBClient,
  table: string,
): Promise<void> {
  const { fields, primaryIndex, ttl } = callsTable;
  try {
    await client.send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: Object.entries(fields).map(([name, type]) => ({
          AttributeName: name,
          AttributeType: type === "number" ? "N" : "S",
        })),
        KeySchema: [
          { AttributeName: primaryIndex.hashKey, KeyType: "HASH" },
          { AttributeName: primaryIndex.rangeKey, KeyType: "RANGE" },
        ],
      }),
    );
  } catch (error) {
    if (error instanceof ResourceInUseException) return;
    throw error;
  }
  await client.send(
    new UpdateTimeToLiveCommand({
      TableName: table,
      TimeToLiveSpecification: { AttributeName: ttl, Enabled: true },
    }),
  );
}

/**
 * Counts in DynamoDB Local at `endpoint`, in a table made on the first call:
 * for e2e and a developer's machine.
 */
export function localCallCounter(endpoint: string, table: string): CallCounter {
  const client = dynamoClient(endpoint);
  const count = dynamoCallCounter({ client, table });
  let ready: Promise<void> | undefined;
  return async (sub, minute, kind) => {
    ready ??= createCallsTable(client, table);
    try {
      await ready;
    } catch (error) {
      ready = undefined;
      throw error;
    }
    return count(sub, minute, kind);
  };
}
