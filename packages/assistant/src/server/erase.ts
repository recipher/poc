import {
  type AttributeValue,
  type DynamoDBClient,
  GetItemCommand,
  QueryCommand,
  ScanCommand,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";

import {
  carriesHolidays,
  deleteKeys,
  deletePartition,
  type Item,
  keyPrefixes,
  titleOf,
  userKey,
} from "./store.ts";

/** What erasing a User deleted. */
export interface Erased {
  /** The User's own Conversations, each with everything in it. */
  conversations: number;
  /** Their Daily limit counters. */
  dailyLimitCounters: number;
  /** The messages they sent as an Impersonator, in other Users' Conversations. */
  impersonatorMessages: number;
  /** The replies to those messages. */
  impersonatorReplies: number;
  /** Those replies' tool calls, and the tool calls of a reply never saved. */
  impersonatorToolCalls: number;
  /** Those replies' Proposals. */
  impersonatorProposals: number;
  /** The other Users' Conversations that held those messages. */
  impersonatedConversations: number;
  /** Those of them left with no message, so deleted whole. */
  emptiedConversations: number;
}

/**
 * Whether `value` could be an Auth0 `sub`, `<connection>|<id>`, which is
 * what the table is keyed by (ADR 0040): an email address typed by mistake
 * isn't one. The id may hold an `@`, as an enterprise connection's does
 * (`waad|dana@example.com`).
 */
export function isAuth0Sub(value: string): boolean {
  const bar = value.indexOf("|");
  return bar > 0 && bar < value.length - 1;
}

/**
 * What erasing a User would delete, as `findUser` found it: `counts`, and
 * whether there's `nothing` of theirs at all. An in-flight marker is
 * something, though no count names it. `eraseFound` deletes it.
 */
export interface Found {
  counts: Erased;
  nothing: boolean;
  /** Everything in the User's own partition. */
  owned: Item[];
  /** What they sent as an Impersonator, by Conversation. */
  impersonated: FoundAsImpersonator[];
}

/** What an Impersonator's erasing takes from one Conversation, another User's. */
interface FoundAsImpersonator {
  /** Their messages in it. */
  messages: Item[];
  /** The replies to those messages. */
  replies: Item[];
  /** Those replies' tool calls, and the tool calls of a reply never saved. */
  toolCalls: Item[];
  /** Those replies' Proposals. */
  proposals: Item[];
  /**
   * The Conversation's own row, in its owner's partition, where they began
   * it: its title was cut from their words.
   */
  conversation?: Item;
  /** The first message left, which a Conversation they began is titled from. */
  firstRemaining?: Item;
  /** Everything in it, for one left with no message, which goes whole. */
  items: Item[];
}

/**
 * Erases everything the Assistant holds of the User `userSub` (their Auth0
 * `sub`), for good:
 *
 * - everything they own: their Conversations, each with its messages and
 *   tool calls and Proposals, their Daily limit counters and their
 *   in-flight marker;
 * - each message they sent as an Impersonator in another User's
 *   Conversation, with every reply to it (a reply tried again has several)
 *   and whatever those replies kept: any item of that Conversation carrying
 *   a reply's id as its `replyId`, as a tool call and a Proposal do, the
 *   reply's own message saved or not. The rest of the Conversation stays, with no
 *   placeholder, but one they began is titled again from the first message
 *   left, and one left with no message is deleted whole.
 *
 * It's `findUser`, then `eraseFound`: `scripts/erase.ts` runs the two
 * apart, to say what was found before anything goes. Safe to run again: a
 * second run finds nothing.
 */
export async function eraseUser(
  client: DynamoDBClient,
  tableName: string,
  userSub: string,
): Promise<Erased> {
  return eraseFound(
    client,
    tableName,
    await findUser(client, tableName, userSub),
  );
}

/**
 * Finds everything `eraseUser` would delete of the User `userSub`, and
 * deletes nothing: it only reads.
 *
 * The Impersonator's messages are found by scanning the whole table, which
 * the Shell's own grants don't allow: it's run by hand, by `scripts/erase.ts`.
 */
export async function findUser(
  client: DynamoDBClient,
  tableName: string,
  userSub: string,
): Promise<Found> {
  const owned = await queryPartition(client, tableName, userKey(userSub));
  const conversations = owned.filter(isA("conversation"));
  // A Conversation of their own goes whole, whoever sent what in it.
  const own = new Set(conversations.map(({ sk }) => sk!.S!));

  const sentAsImpersonator = await scan(client, tableName, {
    FilterExpression: "impersonatorSub = :sub",
    ExpressionAttributeValues: { ":sub": { S: userSub } },
    ProjectionExpression: "pk",
  });
  const impersonated: FoundAsImpersonator[] = [];
  for (const conversationPk of new Set(
    sentAsImpersonator.map(({ pk }) => pk!.S!),
  )) {
    if (own.has(conversationPk)) continue;
    const found = await findImpersonatorIn(
      client,
      tableName,
      conversationPk,
      userSub,
    );
    if (found) impersonated.push(found);
  }

  const total = (count: (found: FoundAsImpersonator) => number) =>
    impersonated.reduce((sum, found) => sum + count(found), 0);
  return {
    counts: {
      conversations: conversations.length,
      dailyLimitCounters: owned.filter(isA("day")).length,
      impersonatorMessages: total(({ messages }) => messages.length),
      impersonatorReplies: total(({ replies }) => replies.length),
      impersonatorToolCalls: total(({ toolCalls }) => toolCalls.length),
      impersonatorProposals: total(({ proposals }) => proposals.length),
      impersonatedConversations: impersonated.length,
      emptiedConversations: total((found) => (emptied(found) ? 1 : 0)),
    },
    nothing: owned.length === 0 && impersonated.length === 0,
    owned,
    impersonated,
  };
}

/** Whether erasing leaves the Conversation with no message, so deletes it whole. */
const emptied = ({ conversation, firstRemaining }: FoundAsImpersonator) =>
  Boolean(conversation) && !firstRemaining;

/**
 * Deletes what `findUser` found, and says how much: the counts it found.
 * A reply still running as it runs may leave something more, which the
 * next run finds.
 */
export async function eraseFound(
  client: DynamoDBClient,
  tableName: string,
  { counts, owned, impersonated }: Found,
): Promise<Erased> {
  const remove = (items: Item[]) => deleteKeys(client, tableName, items);

  // What they own. A Conversation goes after what's in it, so a run that
  // stops halfway leaves it to be found by the next: nothing else says
  // whose its messages are. A reply still running can save into it until
  // then (`addMessage` needs the Conversation), so what's in it is deleted
  // once more after.
  const conversations = owned.filter(isA("conversation"));
  for (const conversation of conversations) {
    const pk = conversation.sk!.S!;
    await deletePartition(client, tableName, pk);
    await remove([conversation]);
    await deletePartition(client, tableName, pk);
  }
  await remove(owned.filter((item) => !conversations.includes(item)));

  for (const found of impersonated) {
    await eraseImpersonatorFrom(client, tableName, found);
  }
  return counts;
}

/**
 * Finds what `impersonatorSub` sent as an Impersonator in the Conversation
 * whose partition is `conversationPk`, another User's, with the replies to
 * it and what they kept. Nothing where no message of theirs is in it.
 */
async function findImpersonatorIn(
  client: DynamoDBClient,
  tableName: string,
  conversationPk: string,
  impersonatorSub: string,
): Promise<FoundAsImpersonator | undefined> {
  const items = await queryPartition(client, tableName, conversationPk);
  const messages = items.filter(isA("message"));
  const userMessages = messages.filter(({ role }) => role?.S === "user");
  const theirMessages = userMessages.filter(
    (message) => message.impersonatorSub?.S === impersonatorSub,
  );
  if (theirMessages.length === 0) return undefined;

  /**
   * Whether the reply `replyId` was to one of their messages: to the last
   * User message made before it, as ids sort in the order they're made. A
   * reply tried again is to the same message as the failed one before it;
   * one whose server died has tool calls here and no message.
   */
  const toTheirs = (replyId: string) =>
    userMessages.filter((message) => idOf(message) < replyId).at(-1)
      ?.impersonatorSub?.S === impersonatorSub;
  const replies = messages.filter(
    (message) => message.role?.S !== "user" && toTheirs(idOf(message)),
  );
  // Whatever a reply keeps beside itself carries its id, as a tool call
  // and a Proposal do.
  const besideReplies = items.filter(
    (item) =>
      !isA("message")(item) && item.replyId?.S && toTheirs(item.replyId.S),
  );
  const toolCalls = besideReplies.filter(isA("toolCall"));
  const proposals = besideReplies.filter(isA("proposal"));

  const erasedMessages = new Set([...theirMessages, ...replies]);
  const remaining = messages.filter((message) => !erasedMessages.has(message));
  // A Conversation they began has a title cut from their words. It's in
  // its owner's partition, and only the table knows whose: no index runs
  // from a Conversation to its User.
  const beganIt = messages[0] !== remaining[0];
  const [conversation] = beganIt
    ? await scan(client, tableName, {
        FilterExpression: "sk = :sk AND begins_with(pk, :user)",
        ExpressionAttributeValues: {
          ":sk": { S: conversationPk },
          ":user": { S: keyPrefixes.user },
        },
        ProjectionExpression: "pk, sk",
      })
    : [];
  const [firstRemaining] = remaining;
  return {
    messages: theirMessages,
    replies,
    toolCalls,
    proposals,
    ...(conversation && { conversation }),
    ...(firstRemaining && { firstRemaining }),
    items,
  };
}

/** Deletes what `findImpersonatorIn` found in one Conversation. */
async function eraseImpersonatorFrom(
  client: DynamoDBClient,
  tableName: string,
  found: FoundAsImpersonator,
): Promise<void> {
  const remove = (items: Item[]) => deleteKeys(client, tableName, items);
  const {
    messages,
    replies,
    toolCalls,
    proposals,
    conversation,
    firstRemaining,
  } = found;

  // Their messages go last, so a run that stops halfway leaves them to
  // lead the next to whatever is left: nothing else says whose a reply,
  // a tool call, a Proposal or a title is.
  await remove([...toolCalls, ...proposals, ...replies]);

  if (conversation && !firstRemaining) {
    // Nothing of the owner's is in it, so it goes whole.
    await remove(found.items.filter((item) => !messages.includes(item)));
    await remove([conversation]);
  } else if (conversation && firstRemaining) {
    // Titled from the first message left, as a new Conversation is.
    const { Item: first } = await client.send(
      new GetItemCommand({
        TableName: tableName,
        Key: { pk: firstRemaining.pk!, sk: firstRemaining.sk! },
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

  await remove(messages);
}

/** Whether an item is of the kind `kind`, by what its `sk` begins with. */
const isA =
  (kind: keyof typeof keyPrefixes) =>
  ({ sk }: Item) =>
    sk?.S?.startsWith(keyPrefixes[kind]) ?? false;

/** A message's id: its `sk` without what it begins with. */
const idOf = ({ sk }: Item) => sk!.S!.slice(keyPrefixes.message.length);

/** Every item `read` finds, a page at a time. */
async function everyPage(
  client: DynamoDBClient,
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

/**
 * Everything in the partition `pk`, in `sk` order: each item's key, with
 * what tells whose a message or a tool call is, and a tool call's
 * `carriesHolidays` mark.
 */
export const queryPartition = (
  client: DynamoDBClient,
  tableName: string,
  pk: string,
) =>
  everyPage(
    client,
    (start) =>
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": { S: pk } },
        ProjectionExpression: `pk, sk, #role, impersonatorSub, replyId, ${carriesHolidays}`,
        ExpressionAttributeNames: { "#role": "role" },
        ConsistentRead: true,
        ExclusiveStartKey: start,
      }),
  );

/** Scan the whole table and return the projected fields of matching items. */
export const scan = (
  client: DynamoDBClient,
  tableName: string,
  options: {
    FilterExpression: string;
    ExpressionAttributeValues: Record<string, AttributeValue>;
    ProjectionExpression: string;
  },
) =>
  everyPage(
    client,
    (start) =>
      new ScanCommand({
        TableName: tableName,
        ...options,
        ConsistentRead: true,
        ExclusiveStartKey: start,
      }),
  );
