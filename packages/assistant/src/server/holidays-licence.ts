import {
  type AttributeValue,
  BatchWriteItemCommand,
  type DynamoDBClient,
  QueryCommand,
  ScanCommand,
} from "@aws-sdk/client-dynamodb";

import { carriesHolidays } from "./store.ts";

/**
 * Deletes the whole of every Conversation in which a reply used a Tool that
 * said its results carry Holidays' data, from Holidays or from another
 * App's Copy, for good: what HolidayAPI's terms demand of them once the
 * licence has lapsed (ADR 0030). How many Conversations it deleted.
 *
 * Each is found by a tool call marked `carriesHolidays`, by scanning the
 * whole table, which the Shell's own grants don't allow: it's run by hand,
 * by `scripts/licence-lapsed.ts`. The Conversation goes first, so its User
 * sees it gone and nothing more is said in it, and its marked calls last,
 * so a run that stops halfway leaves them to lead the next to whatever is
 * left. Safe to run again: a second run finds nothing.
 */
export async function deleteHolidaysConversations(
  client: DynamoDBClient,
  tableName: string,
): Promise<number> {
  // Every marked call, and every Conversation: nothing but the table says
  // whose a Conversation is, as no index runs from one to its User.
  const found = await scan(client, tableName, {
    FilterExpression: `${carriesHolidays} = :true OR begins_with(sk, :conversation)`,
    ExpressionAttributeValues: {
      ":true": { BOOL: true },
      ":conversation": { S: keyPrefixes.conversation },
    },
    ProjectionExpression: `pk, sk, ${carriesHolidays}`,
  });
  // A Conversation's partition is its `sk`.
  const carried = new Set(found.filter(isMarked).map(({ pk }) => pk!.S!));

  for (const conversationPk of carried) {
    await deleteKeys(
      client,
      tableName,
      found.filter(({ sk }) => sk?.S === conversationPk),
    );
    const items = await partition(client, tableName, conversationPk);
    await deleteKeys(
      client,
      tableName,
      items.filter((item) => !isMarked(item)),
    );
    await deleteKeys(client, tableName, items.filter(isMarked));
  }
  return carried.size;
}

const isMarked = (item: Item) => item[carriesHolidays]?.BOOL === true;

// The rest stands in for what erasing a User shares from `store.ts`, and
// goes when the two meet: `keyPrefixes`, `Item`, `deleteKeys`, and `scan`
// and `partition` beside `eraseUser`.

type Item = Record<string, AttributeValue>;

/** What a Conversation's `sk`, and its partition, begins with. */
const keyPrefixes = { conversation: "CONV#" } as const;

/** The most deletes one BatchWriteItem takes. */
const deletesAtOnce = 25;

/**
 * Deletes the items with the keys `keys` (each item's `pk` and `sk`),
 * however many, in batches. It needs `dynamodb:BatchWriteItem`.
 */
async function deleteKeys(
  client: DynamoDBClient,
  tableName: string,
  keys: Item[],
): Promise<void> {
  for (let from = 0; from < keys.length; from += deletesAtOnce) {
    let deletes = keys
      .slice(from, from + deletesAtOnce)
      .map(({ pk, sk }) => ({ DeleteRequest: { Key: { pk, sk } as Item } }));
    while (deletes.length > 0) {
      const { UnprocessedItems } = await client.send(
        new BatchWriteItemCommand({ RequestItems: { [tableName]: deletes } }),
      );
      deletes = (UnprocessedItems?.[tableName] ?? []).flatMap(
        ({ DeleteRequest }) =>
          DeleteRequest?.Key
            ? [{ DeleteRequest: { Key: DeleteRequest.Key } }]
            : [],
      );
    }
  }
}

/** Everything in the partition `pk`: each item's key, and its mark. */
async function partition(
  client: DynamoDBClient,
  tableName: string,
  pk: string,
): Promise<Item[]> {
  const items: Item[] = [];
  let start: Item | undefined;
  do {
    const { Items = [], LastEvaluatedKey } = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": { S: pk } },
        ProjectionExpression: `pk, sk, ${carriesHolidays}`,
        ConsistentRead: true,
        ExclusiveStartKey: start,
      }),
    );
    items.push(...Items);
    start = LastEvaluatedKey;
  } while (start);
  return items;
}

/** Every item in the table that `filter` passes: it reads the whole table. */
async function scan(
  client: DynamoDBClient,
  tableName: string,
  filter: {
    FilterExpression: string;
    ExpressionAttributeValues: Record<string, AttributeValue>;
    ProjectionExpression: string;
  },
): Promise<Item[]> {
  const items: Item[] = [];
  let start: Item | undefined;
  do {
    const { Items = [], LastEvaluatedKey } = await client.send(
      new ScanCommand({
        TableName: tableName,
        ...filter,
        ConsistentRead: true,
        ExclusiveStartKey: start,
      }),
    );
    items.push(...Items);
    start = LastEvaluatedKey;
  } while (start);
  return items;
}
