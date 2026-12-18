import {
  type AttributeValue,
  BatchWriteItemCommand,
  type DynamoDBClient,
  QueryCommand,
  ScanCommand,
} from "@aws-sdk/client-dynamodb";

import { carriesHolidays } from "./store.ts";

/**
 * Every marked tool call, and every Conversation's row: nothing but the
 * table says whose a Conversation is, as no index runs from one to its
 * User. Found by scanning the whole table, which the Shell's own grants
 * don't allow.
 */
async function markedCallsAndConversations(
  client: DynamoDBClient,
  tableName: string,
) {
  const found = await scan(client, tableName, {
    FilterExpression: `${carriesHolidays} = :true OR begins_with(sk, :conversation)`,
    ExpressionAttributeValues: {
      ":true": { BOOL: true },
      ":conversation": { S: keyPrefixes.conversation },
    },
    ProjectionExpression: `pk, sk, ${carriesHolidays}`,
  });
  const markedCalls = found.filter(isMarked);
  // A marked call's partition is its Conversation's, which is the `sk` of
  // the Conversation's row in its User's.
  const conversationPks = new Set(markedCalls.map(({ pk }) => pk!.S!));
  const rows = found.filter(({ sk }) => conversationPks.has(sk?.S ?? ""));
  return { markedCalls, conversationPks, rows };
}

/** What a lapsed licence has to delete, as counts and nothing else. */
export interface HolidaysConversationsFound {
  /** The Conversations with a tool call marked `carriesHolidays`. */
  conversations: number;
  /**
   * The Users they belong to. A Conversation whose row a stopped run
   * already deleted is nobody's.
   */
  users: number;
  /** The marked tool calls in them. */
  toolCalls: number;
}

/**
 * What {@link deleteHolidaysConversations} would delete, deleting nothing.
 */
export async function findHolidaysConversations(
  client: DynamoDBClient,
  tableName: string,
): Promise<HolidaysConversationsFound> {
  const { markedCalls, conversationPks, rows } =
    await markedCallsAndConversations(client, tableName);
  return {
    conversations: conversationPks.size,
    users: new Set(rows.map(({ pk }) => pk!.S!)).size,
    toolCalls: markedCalls.length,
  };
}

/**
 * Deletes the whole of every Conversation in which a reply used a Tool that
 * said its results carry Holidays' data, from Holidays or from another
 * App's Copy, for good: what HolidayAPI's terms demand of them once the
 * licence has lapsed (ADR 0093, "The licence"). How many Conversations it
 * deleted.
 *
 * Each is found by a tool call marked `carriesHolidays`. The Conversation's
 * row goes first, so its User sees it gone and nothing more is said in it,
 * and its marked calls last, so a run that stops halfway leaves them to
 * lead the next to whatever is left. Safe to run again: a second run finds
 * nothing.
 */
export async function deleteHolidaysConversations(
  client: DynamoDBClient,
  tableName: string,
): Promise<number> {
  const { conversationPks, rows } = await markedCallsAndConversations(
    client,
    tableName,
  );
  for (const conversationPk of conversationPks) {
    await deleteKeys(
      client,
      tableName,
      rows.filter(({ sk }) => sk?.S === conversationPk),
    );
    const items = await partition(client, tableName, conversationPk);
    await deleteKeys(
      client,
      tableName,
      items.filter((item) => !isMarked(item)),
    );
    await deleteKeys(client, tableName, items.filter(isMarked));
  }
  return conversationPks.size;
}

/**
 * The steps of `scripts/licence-lapsed.ts`: says what it found, as counts,
 * and deletes it only once `confirm`'s answer to its question is `delete`.
 * A `dryRun` stops after the counts, and so does finding nothing, neither
 * asking. Whatever it says holds counts and the table's name only, never
 * anything of a Conversation or its User.
 *
 * It deletes what it finds as it deletes, which a reply still running may
 * have added to since the count.
 */
export async function lapseLicence(
  client: DynamoDBClient,
  tableName: string,
  {
    dryRun,
    confirm,
    say,
  }: {
    dryRun: boolean;
    /** Asks the operator `question`: what they typed. */
    confirm: (question: string) => Promise<string>;
    say: (line: string) => void;
  },
): Promise<"dry-run" | "nothing-found" | "not-confirmed" | "deleted"> {
  const found = await findHolidaysConversations(client, tableName);
  say(
    `Found ${found.conversations} Conversations that carried Holidays’ data in ${tableName}, of ${found.users} Users, with ${found.toolCalls} marked tool calls.`,
  );
  if (dryRun) {
    say("Dry run: nothing was deleted.");
    return "dry-run";
  }
  if (found.conversations === 0) {
    say("Nothing to delete.");
    return "nothing-found";
  }
  const typed = await confirm(
    "Delete them, with everything in them? It can’t be undone. Type “delete” to go on: ",
  );
  if (typed.trim() !== "delete") {
    say("Nothing was deleted.");
    return "not-confirmed";
  }
  const conversations = await deleteHolidaysConversations(client, tableName);
  say(
    `Deleted ${conversations} Conversations that carried Holidays’ data from ${tableName}, with everything in them.`,
  );
  return "deleted";
}

const isMarked = (item: Item) => item[carriesHolidays]?.BOOL === true;

// The table's plumbing this file needs: `Item`, `keyPrefixes`, `deleteKeys`,
// `partition` and `scan`.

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
