// Deleting Conversations past their days (ADR 0040): what the daily
// `AssistantExpiry` job does, and its Lambda handler. The store already
// treats such a Conversation as gone (`keptSince`), so the job only clears
// away what no one can see.
import {
  ConditionalCheckFailedException,
  DeleteItemCommand,
  type DynamoDBClient,
  QueryCommand,
  ScanCommand,
} from "@aws-sdk/client-dynamodb";
import { writerPaused } from "@poc/auth/maintenance";

import { conversationDays } from "../index.ts";
import { updatedIndex } from "../infra.ts";
import { dynamoClient } from "./client.ts";
import { deletePartition, type Item, keptSince, keyPrefixes } from "./store.ts";

/**
 * How long past its days the job leaves a Conversation, in ms: far longer
 * than any reply runs. A reply to a message sent just inside the days may
 * still be saving its tool calls once they're over, and would leave them
 * behind in a partition the job had already emptied.
 */
const expiryGraceMs = 60 * 60 * 1000;

/**
 * Deletes every Conversation whose last message is over `conversationDays`
 * (and `expiryGraceMs`) before `now`, with everything in it, its messages
 * and tool calls, and returns how many Conversations went.
 *
 * It needs only `dynamodb:Scan` on the index of Conversations, and
 * `dynamodb:Query` and `dynamodb:DeleteItem` on the table: so it deletes
 * one item at a time, with no BatchWriteItem.
 *
 * The index is read late (it's eventually consistent) and the store's
 * clock is another machine's, so each Conversation is read again, from the
 * table, before anything of it is deleted: one used since is left whole.
 * Its items then go before the Conversation itself, so a run that fails
 * part-way leaves it for the next to finish.
 */
export async function deleteExpiredConversations(
  client: DynamoDBClient,
  tableName: string,
  now: Date = new Date(),
): Promise<number> {
  const before = keptSince(new Date(now.getTime() - expiryGraceMs));
  const expired = {
    ConditionExpression: "updated < :before",
    ExpressionAttributeValues: { ":before": { S: before } },
  };
  const deleteItem = (key: Item) =>
    client.send(new DeleteItemCommand({ TableName: tableName, Key: key }));

  let deleted = 0;
  let start: Item | undefined;
  do {
    const { Items = [], LastEvaluatedKey } = await client.send(
      new ScanCommand({
        TableName: tableName,
        IndexName: updatedIndex,
        FilterExpression: "updated < :before AND begins_with(sk, :conv)",
        ExpressionAttributeValues: {
          ":before": { S: before },
          ":conv": { S: keyPrefixes.conversation },
        },
        ProjectionExpression: "pk, sk",
        ExclusiveStartKey: start,
      }),
    );
    for (const { pk, sk } of Items) {
      if (!pk?.S || !sk?.S) continue;
      // A Query, as the job may not GetItem.
      const { Count = 0 } = await client.send(
        new QueryCommand({
          TableName: tableName,
          KeyConditionExpression: "pk = :pk AND sk = :sk",
          FilterExpression: expired.ConditionExpression,
          ExpressionAttributeValues: {
            ...expired.ExpressionAttributeValues,
            ":pk": pk,
            ":sk": sk,
          },
          Select: "COUNT",
          ConsistentRead: true,
        }),
      );
      if (Count === 0) continue;
      await deletePartition(client, tableName, sk.S, (keys) =>
        Promise.all(keys.map(deleteItem)),
      );
      try {
        await client.send(
          new DeleteItemCommand({
            TableName: tableName,
            Key: { pk, sk },
            ...expired,
          }),
        );
        deleted++;
      } catch (error) {
        if (!(error instanceof ConditionalCheckFailedException)) throw error;
      }
    }
    start = LastEvaluatedKey;
  } while (start);
  return deleted;
}

// Read once per container, so it keeps the switch's 30 s cache.
const paused = writerPaused("shell");

/**
 * `AssistantExpiry`'s daily run, on the table `ASSISTANT_TABLE` names. A
 * failure throws, and the next day's run deletes what this one left. While
 * the suite is under Maintenance (ADR 0048) it skips its run, deleting
 * nothing: the store hides what's past its days all the same.
 */
export async function handler(): Promise<{ deleted: number }> {
  if (await paused()) {
    console.log(
      "Skipped deleting Conversations: the suite is under Maintenance.",
    );
    return { deleted: 0 };
  }
  const tableName = process.env.ASSISTANT_TABLE;
  if (!tableName) throw new Error("ASSISTANT_TABLE isn't set.");
  const client = dynamoClient();
  try {
    const deleted = await deleteExpiredConversations(client, tableName);
    console.log(
      `Deleted ${deleted} Conversations past ${conversationDays} days.`,
    );
    return { deleted };
  } finally {
    client.destroy();
  }
}
