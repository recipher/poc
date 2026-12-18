import {
  type AttributeValue,
  BatchWriteItemCommand,
  type DynamoDBClient,
  GetItemCommand,
  QueryCommand,
  ScanCommand,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";

import { titleLength } from "../index.ts";

type Item = Record<string, AttributeValue>;

/** What an Erasure deleted. */
export interface Erased {
  /** The User's own Conversations, each with everything in it. */
  conversations: number;
  /** Their Daily limit counters. */
  dailyLimitCounters: number;
  /** The messages they sent as an Impersonator, in other Users' Conversations. */
  impersonatorMessages: number;
  /** The replies to those messages. */
  impersonatorReplies: number;
  /** What those replies kept beside them: their tool calls. */
  impersonatorReplyItems: number;
  /** The other Users' Conversations that held those messages. */
  impersonatedConversations: number;
  /** Those of them left with no message, so deleted whole. */
  emptiedConversations: number;
}

/**
 * Erases everything the Assistant holds of the User `userSub` (their Auth0
 * `sub`), for good:
 *
 * - everything they own: their Conversations, each with its messages and
 *   tool calls, their Daily limit counters and their in-flight marker;
 * - each message they sent as an Impersonator in another User's
 *   Conversation, with every reply to it (a reply tried again has several)
 *   and whatever those replies kept: any item of that Conversation carrying
 *   one of their ids as its `replyId`, as a tool call does. The rest of the
 *   Conversation stays, with no placeholder.
 *
 * The Impersonator's messages are found by scanning the whole table, which
 * the Shell's own grants don't allow: it's run by hand, by `scripts/erase.ts`.
 * Safe to run again: a second run finds nothing.
 */
export async function eraseUser(
  client: DynamoDBClient,
  tableName: string,
  userSub: string,
): Promise<Erased> {
  /** Every item `read` finds, a page at a time. */
  async function all(
    read: (start: Item | undefined) => QueryCommand | ScanCommand,
  ): Promise<Item[]> {
    const items: Item[] = [];
    let start: Item | undefined;
    do {
      // The two commands' outputs are alike, but `send` is overloaded.
      const command = read(start);
      const { Items = [], LastEvaluatedKey } =
        command instanceof QueryCommand
          ? await client.send(command)
          : await client.send(command);
      items.push(...Items);
      start = LastEvaluatedKey;
    } while (start);
    return items;
  }

  /** Everything in the partition `pk`, in `sk` order. */
  const partition = (pk: string) =>
    all(
      (start) =>
        new QueryCommand({
          TableName: tableName,
          KeyConditionExpression: "pk = :pk",
          ExpressionAttributeValues: { ":pk": { S: pk } },
          // Its key, and what tells whose a message or a tool call is.
          ProjectionExpression: "pk, sk, #role, impersonatorSub, replyId",
          ExpressionAttributeNames: { "#role": "role" },
          ConsistentRead: true,
          ExclusiveStartKey: start,
        }),
    );

  /** Deletes `items`, 25 at a time, as BatchWriteItem takes them. */
  async function remove(items: Item[]): Promise<void> {
    for (let from = 0; from < items.length; from += 25) {
      let deletes = items.slice(from, from + 25).map(({ pk, sk }) => ({
        DeleteRequest: { Key: { pk: pk!, sk: sk! } as Item },
      }));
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

  // What they own. A Conversation goes after what's in it, so a run that
  // stops halfway leaves it to be found by the next: nothing else says
  // whose its messages are. A reply still running can save into it until
  // then (`addMessage` needs the Conversation), so what's in it is deleted
  // once more after.
  const owned = await partition(`USER#${userSub}`);
  const conversations = owned.filter(({ sk }) => sk?.S?.startsWith("CONV#"));
  for (const conversation of conversations) {
    const pk = conversation.sk!.S!;
    await remove(await partition(pk));
    await remove([conversation]);
    await remove(await partition(pk));
  }
  await remove(owned.filter((item) => !conversations.includes(item)));

  // What they sent as an Impersonator, by Conversation.
  const sent = await all(
    (start) =>
      new ScanCommand({
        TableName: tableName,
        FilterExpression: "impersonatorSub = :sub",
        ExpressionAttributeValues: { ":sub": { S: userSub } },
        ProjectionExpression: "pk",
        ConsistentRead: true,
        ExclusiveStartKey: start,
      }),
  );
  const impersonated = [...new Set(sent.map(({ pk }) => pk!.S!))];

  const erased: Erased = {
    conversations: conversations.length,
    dailyLimitCounters: owned.filter(({ sk }) => sk?.S?.startsWith("DAY#"))
      .length,
    impersonatorMessages: 0,
    impersonatorReplies: 0,
    impersonatorReplyItems: 0,
    impersonatedConversations: impersonated.length,
    emptiedConversations: 0,
  };

  for (const pk of impersonated) {
    const items = await partition(pk);
    const messages = items.filter(({ sk }) => sk?.S?.startsWith("MSG#"));

    // Their messages, and each reply up to the next User message: a reply
    // tried again leaves the failed one before it, to the same message.
    const theirs: Item[] = [];
    const replies: Item[] = [];
    let erasing = false;
    for (const message of messages) {
      if (message.role?.S === "user") {
        erasing = message.impersonatorSub?.S === userSub;
        if (erasing) theirs.push(message);
      } else if (erasing) {
        replies.push(message);
      }
    }
    const replyIds = new Set(
      replies.map(({ sk }) => sk!.S!.slice("MSG#".length)),
    );
    const kept = items.filter(
      ({ sk, replyId }) =>
        !sk?.S?.startsWith("MSG#") && replyId?.S && replyIds.has(replyId.S),
    );
    if (theirs.length === 0) continue;

    // Their messages go last, so a run that stops halfway leaves them to
    // lead the next to whatever is left: nothing else says whose a reply,
    // a tool call or a title is.
    await remove([...kept, ...replies]);

    const gone = new Set([...theirs, ...replies]);
    const left = messages.filter((message) => !gone.has(message));
    const began = messages[0] !== left[0];
    // The Conversation itself is in its owner's partition, and only the
    // table knows whose: no index runs from a Conversation to its User.
    const [conversation] = began
      ? await all(
          (start) =>
            new ScanCommand({
              TableName: tableName,
              FilterExpression: "sk = :sk AND begins_with(pk, :user)",
              ExpressionAttributeValues: {
                ":sk": { S: pk },
                ":user": { S: "USER#" },
              },
              ProjectionExpression: "pk, sk",
              ConsistentRead: true,
              ExclusiveStartKey: start,
            }),
        )
      : [];

    if (conversation && left.length === 0) {
      // Nothing of the owner's is in it: only a title cut from the
      // Impersonator's words, so it goes whole.
      await remove(items.filter((item) => !theirs.includes(item)));
      await remove([conversation]);
      erased.emptiedConversations += 1;
    } else if (conversation) {
      // Its title was cut from the message that began it: cut it from the
      // first message left, as a new Conversation's is.
      const { Item: first } = await client.send(
        new GetItemCommand({
          TableName: tableName,
          Key: { pk: left[0]!.pk!, sk: left[0]!.sk! },
          ConsistentRead: true,
        }),
      );
      await client.send(
        new UpdateItemCommand({
          TableName: tableName,
          Key: { pk: conversation.pk!, sk: conversation.sk! },
          UpdateExpression: "SET title = :title",
          ConditionExpression: "attribute_exists(pk)",
          ExpressionAttributeValues: {
            ":title": { S: titleOf(first?.text?.S ?? "") },
          },
        }),
      );
    }

    await remove(theirs);
    erased.impersonatorMessages += theirs.length;
    erased.impersonatorReplies += replies.length;
    erased.impersonatorReplyItems += kept.length;
  }

  return erased;
}

/** A Conversation's title, cut from the message that begins it. */
const titleOf = (text: string) =>
  [...text.trim()].slice(0, titleLength).join("");
