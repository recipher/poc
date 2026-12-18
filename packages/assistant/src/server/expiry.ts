// Deleting Conversations past their days (ADR 0040): what the daily
// `AssistantExpiry` job does, and its Lambda handler. The store already
// treats such a Conversation as gone (`keptSince`), so the job only clears
// away what no one can see.
import {
  type AttributeValue,
  ConditionalCheckFailedException,
  DeleteItemCommand,
  type DynamoDBClient,
  QueryCommand,
  ScanCommand,
} from "@aws-sdk/client-dynamodb";
import { writerPaused } from "@poc/auth/maintenance";

import { conversationDays } from "../index.ts";
import { dynamoClient } from "./client.ts";
import { keptSince } from "./store.ts";

/**
 * How long past its days the job leaves a Conversation, in ms: far longer
 * than any reply runs. A reply to a message sent just inside the days may
 * still be saving its tool calls once they're over, and would leave them
 * behind in a partition the job had already emptied.
 */
export const expiryGraceMs = 60 * 60 * 1000;

/** How many of a Conversation's items are deleted at a time. */
const deletesAtOnce = 25;

type Key = Record<string, AttributeValue>;

/**
 * Deletes every Conversation whose last message is over `conversationDays`
 * (and `expiryGraceMs`) before `now`, with everything in it, its messages
 * and tool calls, and returns how many Conversations went.
 *
 * It needs only `dynamodb:Scan` on the `byUpdated` index, which holds
 * nothing but Conversations, and `dynamodb:Query` and `dynamodb:DeleteItem`
 * on the table. A Conversation's items go before the Conversation itself,
 * so a run that fails part-way leaves it for the next to finish.
 */
export async function deleteExpiredConversations(
  client: DynamoDBClient,
  tableName: string,
  now: Date = new Date(),
): Promise<number> {
  const before = keptSince(new Date(now.getTime() - expiryGraceMs));
  let deleted = 0;
  let start: Key | undefined;
  do {
    const { Items = [], LastEvaluatedKey } = await client.send(
      new ScanCommand({
        TableName: tableName,
        IndexName: "byUpdated",
        FilterExpression: "updated < :before AND begins_with(sk, :conv)",
        ExpressionAttributeValues: {
          ":before": { S: before },
          ":conv": { S: "CONV#" },
        },
        ProjectionExpression: "pk, sk",
        ExclusiveStartKey: start,
      }),
    );
    for (const { pk, sk } of Items) {
      if (!pk?.S || !sk?.S) continue;
      await deleteItemsOf(client, tableName, sk.S);
      try {
        await client.send(
          new DeleteItemCommand({
            TableName: tableName,
            Key: { pk, sk },
            // Not one that's been used since, whatever the clocks say.
            ConditionExpression: "updated < :before",
            ExpressionAttributeValues: { ":before": { S: before } },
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

/** Deletes everything in the partition `pk`: a Conversation's items. */
async function deleteItemsOf(
  client: DynamoDBClient,
  tableName: string,
  pk: string,
): Promise<void> {
  for (;;) {
    const { Items = [] } = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": { S: pk } },
        ProjectionExpression: "pk, sk",
        ConsistentRead: true,
        Limit: deletesAtOnce,
      }),
    );
    if (Items.length === 0) return;
    await Promise.all(
      Items.map((key) =>
        client.send(new DeleteItemCommand({ TableName: tableName, Key: key })),
      ),
    );
  }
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
