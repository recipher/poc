import {
  type AttributeValue,
  BatchWriteItemCommand,
  ConditionalCheckFailedException,
  DeleteItemCommand,
  type DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  TransactionCanceledException,
  TransactWriteItemsCommand,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";

import type { EndReason } from "../sse.ts";

/** A model call's tokens, as Bedrock reports them. */
export interface Usage {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

/**
 * A Conversation, owned by `userSub`: the Session's Auth0 `sub`, the
 * Impersonated User's during an Impersonation, never an email (ADR 0040).
 * Times are ISO 8601.
 */
export interface Conversation {
  id: string;
  userSub: string;
  title: string;
  created: string;
  updated: string;
}

/** A User's message, with where they sent it from. */
export interface UserMessage {
  id: string;
  role: "user";
  text: string;
  created: string;
  app: string;
  location: string;
  pageTitle: string;
  /** The Impersonator's `sub`, when sent during an Impersonation. */
  impersonatorSub?: string;
}

/** The Assistant's reply: the raw Markdown it sent, and how it ended. */
export interface AssistantMessage {
  id: string;
  role: "assistant";
  text: string;
  created: string;
  modelId: string;
  usage: Usage;
  /**
   * Set when `usage` is the Assistant's estimate: Bedrock reports usage only
   * at a reply's end, so a reply cut short has none of its own.
   */
  usageEstimated?: true;
  endReason: EndReason;
}

export type Message = UserMessage | AssistantMessage;

/**
 * The in-flight marker: the one reply a User has running, across all their
 * tabs. `replyId` tells this reply's marker from a later one's, and `stop`
 * is set by `POST /assistant/replies/stop`. It expires at `expires`, the
 * Shell's timeout after the reply started, so a server that dies mid-reply
 * frees the User; DynamoDB's TTL then deletes it, in its own time.
 */
export interface Replying {
  conversationId: string;
  replyId: string;
  stop: boolean;
  expires: Date;
}

/**
 * Where Conversations and their messages are kept. A message's `id` is a
 * ULID, so a Conversation's messages read back in the order they were made.
 */
export interface ConversationStore {
  createConversation(conversation: Conversation): Promise<void>;
  /** `userSub`'s Conversation `id`, or none: another User's isn't theirs. */
  findConversation(
    userSub: string,
    id: string,
  ): Promise<Conversation | undefined>;
  /** `userSub`'s Conversations, newest first by `updated`. */
  listConversations(userSub: string): Promise<Conversation[]>;
  /**
   * Marks `userSub`'s Conversation `id` as used at `updated`: false if it's
   * gone.
   */
  touchConversation(
    userSub: string,
    id: string,
    updated: string,
  ): Promise<boolean>;
  /**
   * Deletes `userSub`'s Conversation `id` and every message in it, for
   * good. The Conversation goes first, so nothing can be added to it once
   * the delete has begun.
   */
  deleteConversation(userSub: string, id: string): Promise<void>;
  /**
   * Adds `message` to `userSub`'s Conversation `conversationId`, marking it
   * used at the message's `created`, in one transaction that's made only
   * if the Conversation still exists: false if it's gone (deleted while a
   * reply was on its way).
   */
  addMessage(
    userSub: string,
    conversationId: string,
    message: Message,
  ): Promise<boolean>;
  /** A Conversation's messages, oldest first. */
  messages(conversationId: string): Promise<Message[]>;
  /** What `userSub` has spent on UTC `day` (`YYYY-MM-DD`), in dollars. */
  dailySpend(userSub: string, day: string): Promise<number>;
  /**
   * Adds `amount` dollars to `userSub`'s spend on `day`. The counter
   * expires (by TTL) at `expiresAt`, once the day is over.
   */
  addDailySpend(
    userSub: string,
    day: string,
    amount: number,
    expiresAt: Date,
  ): Promise<void>;
  /**
   * Marks `userSub` as replying, unless a reply of theirs is still in
   * flight at `now`, when it's false.
   */
  startReply(
    userSub: string,
    replying: Omit<Replying, "stop">,
    now: Date,
  ): Promise<boolean>;
  /** The reply `userSub` has in flight at `now`, if any. */
  replying(userSub: string, now: Date): Promise<Replying | undefined>;
  /** Asks `userSub`'s reply in flight at `now`, if any, to stop. */
  stopReply(userSub: string, now: Date): Promise<void>;
  /** Clears `userSub`'s marker, if it's still reply `replyId`'s. */
  endReply(userSub: string, replyId: string): Promise<void>;
}

const userKey = (userSub: string) => `USER#${userSub}`;
const conversationKey = (id: string) => `CONV#${id}`;
const messageKey = (id: string) => `MSG#${id}`;
const dayKey = (day: string) => `DAY#${day}`;
const replyingKey = "REPLYING";

/** A time as DynamoDB's TTL keeps it: whole seconds since the epoch. */
const epochSeconds = (time: Date) => Math.floor(time.getTime() / 1000);

const s = (value: string): AttributeValue => ({ S: value });
const n = (value: number): AttributeValue => ({ N: String(value) });

type Item = Record<string, AttributeValue>;

const str = (item: Item, name: string) => item[name]?.S ?? "";
const num = (item: Item, name: string) => Number(item[name]?.N ?? 0);

/** The store on the Assistant's DynamoDB table (`assistantTable`). */
export function dynamoConversationStore(
  client: DynamoDBClient,
  tableName: string,
): ConversationStore {
  /** Marks `userSub`'s Conversation `id` used at `updated`, if it exists. */
  const touch = (userSub: string, id: string, updated: string) => ({
    TableName: tableName,
    Key: { pk: s(userKey(userSub)), sk: s(conversationKey(id)) },
    UpdateExpression: "SET updated = :updated",
    ConditionExpression: "attribute_exists(pk)",
    ExpressionAttributeValues: { ":updated": s(updated) },
  });

  return {
    async createConversation({ id, userSub, title, created, updated }) {
      await client.send(
        new PutItemCommand({
          TableName: tableName,
          Item: {
            pk: s(userKey(userSub)),
            sk: s(conversationKey(id)),
            title: s(title),
            created: s(created),
            updated: s(updated),
          },
          ConditionExpression: "attribute_not_exists(pk)",
        }),
      );
    },

    async findConversation(userSub, id) {
      const { Item } = await client.send(
        new GetItemCommand({
          TableName: tableName,
          Key: { pk: s(userKey(userSub)), sk: s(conversationKey(id)) },
          ConsistentRead: true,
        }),
      );
      if (!Item) return undefined;
      return {
        id,
        userSub,
        title: str(Item, "title"),
        created: str(Item, "created"),
        updated: str(Item, "updated"),
      };
    },

    async listConversations(userSub) {
      const conversations: Conversation[] = [];
      let start: Item | undefined;
      do {
        const { Items = [], LastEvaluatedKey } = await client.send(
          new QueryCommand({
            TableName: tableName,
            IndexName: "byUpdated",
            KeyConditionExpression: "pk = :pk",
            ExpressionAttributeValues: { ":pk": s(userKey(userSub)) },
            ScanIndexForward: false,
            ExclusiveStartKey: start,
          }),
        );
        conversations.push(
          ...Items.map((item) => ({
            id: str(item, "sk").slice("CONV#".length),
            userSub,
            title: str(item, "title"),
            created: str(item, "created"),
            updated: str(item, "updated"),
          })),
        );
        start = LastEvaluatedKey;
      } while (start);
      return conversations;
    },

    async touchConversation(userSub, id, updated) {
      return unlessConditionFails(
        client.send(new UpdateItemCommand(touch(userSub, id, updated))),
      );
    },

    async deleteConversation(userSub, id) {
      // The Conversation first, so a reply racing the delete can't save a
      // message into it (see `addMessage`).
      await client.send(
        new DeleteItemCommand({
          TableName: tableName,
          Key: { pk: s(userKey(userSub)), sk: s(conversationKey(id)) },
        }),
      );
      // A page at a time, since BatchWriteItem takes at most 25 deletes.
      for (;;) {
        const { Items = [] } = await client.send(
          new QueryCommand({
            TableName: tableName,
            KeyConditionExpression: "pk = :pk AND begins_with(sk, :msg)",
            ExpressionAttributeValues: {
              ":pk": s(conversationKey(id)),
              ":msg": s("MSG#"),
            },
            ProjectionExpression: "pk, sk",
            ConsistentRead: true,
            Limit: 25,
          }),
        );
        if (Items.length === 0) break;
        let deletes = Items.map((key) => ({ DeleteRequest: { Key: key } }));
        while (deletes.length > 0) {
          const { UnprocessedItems } = await client.send(
            new BatchWriteItemCommand({
              RequestItems: { [tableName]: deletes },
            }),
          );
          deletes = (UnprocessedItems?.[tableName] ?? []).flatMap(
            ({ DeleteRequest }) =>
              DeleteRequest?.Key
                ? [{ DeleteRequest: { Key: DeleteRequest.Key } }]
                : [],
          );
        }
      }
    },

    async addMessage(userSub, conversationId, message) {
      try {
        await client.send(
          new TransactWriteItemsCommand({
            TransactItems: [
              { Update: touch(userSub, conversationId, message.created) },
              {
                Put: {
                  TableName: tableName,
                  Item: {
                    pk: s(conversationKey(conversationId)),
                    sk: s(messageKey(message.id)),
                    ...messageItem(message),
                  },
                },
              },
            ],
          }),
        );
        return true;
      } catch (error) {
        const conversationGone =
          error instanceof TransactionCanceledException &&
          error.CancellationReasons?.[0]?.Code === "ConditionalCheckFailed";
        if (conversationGone) return false;
        throw error;
      }
    },

    async messages(conversationId) {
      const messages: Message[] = [];
      let start: Item | undefined;
      do {
        const { Items = [], LastEvaluatedKey } = await client.send(
          new QueryCommand({
            TableName: tableName,
            KeyConditionExpression: "pk = :pk AND begins_with(sk, :msg)",
            ExpressionAttributeValues: {
              ":pk": s(conversationKey(conversationId)),
              ":msg": s("MSG#"),
            },
            ConsistentRead: true,
            ExclusiveStartKey: start,
          }),
        );
        messages.push(...Items.map(messageFrom));
        start = LastEvaluatedKey;
      } while (start);
      return messages;
    },

    async dailySpend(userSub, day) {
      const { Item } = await client.send(
        new GetItemCommand({
          TableName: tableName,
          Key: { pk: s(userKey(userSub)), sk: s(dayKey(day)) },
          ConsistentRead: true,
        }),
      );
      return Item ? num(Item, "spend") : 0;
    },

    async addDailySpend(userSub, day, amount, expiresAt) {
      await client.send(
        new UpdateItemCommand({
          TableName: tableName,
          Key: { pk: s(userKey(userSub)), sk: s(dayKey(day)) },
          UpdateExpression: "ADD spend :amount SET expiresAt = :expiresAt",
          ExpressionAttributeValues: {
            ":amount": n(amount),
            ":expiresAt": n(epochSeconds(expiresAt)),
          },
        }),
      );
    },

    async startReply(userSub, { conversationId, replyId, expires }, now) {
      return unlessConditionFails(
        client.send(
          new PutItemCommand({
            TableName: tableName,
            Item: {
              pk: s(userKey(userSub)),
              sk: s(replyingKey),
              conversationId: s(conversationId),
              replyId: s(replyId),
              stop: { BOOL: false },
              expiresAt: n(epochSeconds(expires)),
            },
            ConditionExpression:
              "attribute_not_exists(pk) OR expiresAt <= :now",
            ExpressionAttributeValues: { ":now": n(epochSeconds(now)) },
          }),
        ),
      );
    },

    async replying(userSub, now) {
      const { Item } = await client.send(
        new GetItemCommand({
          TableName: tableName,
          Key: { pk: s(userKey(userSub)), sk: s(replyingKey) },
          ConsistentRead: true,
        }),
      );
      if (!Item || num(Item, "expiresAt") <= epochSeconds(now)) {
        return undefined;
      }
      return {
        conversationId: str(Item, "conversationId"),
        replyId: str(Item, "replyId"),
        stop: Item.stop?.BOOL ?? false,
        expires: new Date(num(Item, "expiresAt") * 1000),
      };
    },

    async stopReply(userSub, now) {
      await unlessConditionFails(
        client.send(
          new UpdateItemCommand({
            TableName: tableName,
            Key: { pk: s(userKey(userSub)), sk: s(replyingKey) },
            UpdateExpression: "SET #stop = :true",
            ConditionExpression: "attribute_exists(pk) AND expiresAt > :now",
            ExpressionAttributeNames: { "#stop": "stop" },
            ExpressionAttributeValues: {
              ":true": { BOOL: true },
              ":now": n(epochSeconds(now)),
            },
          }),
        ),
      );
    },

    async endReply(userSub, replyId) {
      await unlessConditionFails(
        client.send(
          new DeleteItemCommand({
            TableName: tableName,
            Key: { pk: s(userKey(userSub)), sk: s(replyingKey) },
            ConditionExpression: "replyId = :replyId",
            ExpressionAttributeValues: { ":replyId": s(replyId) },
          }),
        ),
      );
    },
  };
}

/** Whether a conditional write was made: false if its condition failed. */
async function unlessConditionFails(write: Promise<unknown>): Promise<boolean> {
  try {
    await write;
    return true;
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return false;
    throw error;
  }
}

function messageItem(message: Message): Item {
  const common = {
    role: s(message.role),
    text: s(message.text),
    created: s(message.created),
  };
  if (message.role === "user") {
    return {
      ...common,
      app: s(message.app),
      location: s(message.location),
      pageTitle: s(message.pageTitle),
      ...(message.impersonatorSub && {
        impersonatorSub: s(message.impersonatorSub),
      }),
    };
  }
  const { usage } = message;
  return {
    ...common,
    modelId: s(message.modelId),
    inputTokens: n(usage.input),
    outputTokens: n(usage.output),
    cacheWriteTokens: n(usage.cacheWrite),
    cacheReadTokens: n(usage.cacheRead),
    ...(message.usageEstimated && { usageEstimated: { BOOL: true } }),
    endReason: s(message.endReason),
  };
}

function messageFrom(item: Item): Message {
  const id = str(item, "sk").slice("MSG#".length);
  const common = { id, text: str(item, "text"), created: str(item, "created") };
  if (str(item, "role") === "user") {
    return {
      ...common,
      role: "user",
      app: str(item, "app"),
      location: str(item, "location"),
      pageTitle: str(item, "pageTitle"),
      ...(item.impersonatorSub && {
        impersonatorSub: str(item, "impersonatorSub"),
      }),
    };
  }
  return {
    ...common,
    role: "assistant",
    modelId: str(item, "modelId"),
    usage: {
      input: num(item, "inputTokens"),
      output: num(item, "outputTokens"),
      cacheWrite: num(item, "cacheWriteTokens"),
      cacheRead: num(item, "cacheReadTokens"),
    },
    ...(item.usageEstimated?.BOOL && { usageEstimated: true as const }),
    endReason: str(item, "endReason") as EndReason,
  };
}
