import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";

import { signOutRecordTtlSeconds } from "./lifetimes";

/**
 * The Sessions that have been signed out, by Auth0's `sid` (ADR 0005). Both
 * reject when the record can't be reached, so callers fail closed.
 */
export type SignOutRecord = {
  /** Whether the Session with this `sid` has been signed out. */
  hasEnded(sid: string): Promise<boolean>;
  /** Records that the Session with this `sid` has been signed out. */
  end(sid: string): Promise<void>;
};

// One client per process, so Lambda reuses its connections. Region,
// credentials and endpoint come from the environment: e2e points it at its
// stub with `AWS_ENDPOINT_URL_DYNAMODB`.
let client: DynamoDBClient | undefined;

/**
 * The sign-out record in the linked DynamoDB table, `Resource.SignOutRecord`.
 * Items are `{ sid, endedAt, expiresAt }` in epoch seconds, where `expiresAt`
 * is the table's TTL.
 */
export function dynamoSignOutRecord(table: { name: string }): SignOutRecord {
  client ??= new DynamoDBClient({ maxAttempts: 2 });
  const dynamo = client;
  return {
    async hasEnded(sid) {
      const { Item } = await dynamo.send(
        new GetItemCommand({
          TableName: table.name,
          Key: { sid: { S: sid } },
          // A sign-out written moments ago must be seen.
          ConsistentRead: true,
        }),
      );
      return Item !== undefined;
    },
    async end(sid) {
      const now = Math.floor(Date.now() / 1000);
      await dynamo.send(
        new PutItemCommand({
          TableName: table.name,
          Item: {
            sid: { S: sid },
            endedAt: { N: String(now) },
            expiresAt: { N: String(now + signOutRecordTtlSeconds) },
          },
        }),
      );
    },
  };
}
