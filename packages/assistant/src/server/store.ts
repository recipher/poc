import {
  type AttributeValue,
  type DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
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
  endReason: EndReason;
}

export type Message = UserMessage | AssistantMessage;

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
  /** Marks `userSub`'s Conversation `id` as used at `updated`. */
  touchConversation(
    userSub: string,
    id: string,
    updated: string,
  ): Promise<void>;
  addMessage(conversationId: string, message: Message): Promise<void>;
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
}

const userKey = (userSub: string) => `USER#${userSub}`;
const conversationKey = (id: string) => `CONV#${id}`;
const messageKey = (id: string) => `MSG#${id}`;
const dayKey = (day: string) => `DAY#${day}`;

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
      await client.send(
        new UpdateItemCommand({
          TableName: tableName,
          Key: { pk: s(userKey(userSub)), sk: s(conversationKey(id)) },
          UpdateExpression: "SET updated = :updated",
          ConditionExpression: "attribute_exists(pk)",
          ExpressionAttributeValues: { ":updated": s(updated) },
        }),
      );
    },

    async addMessage(conversationId, message) {
      await client.send(
        new PutItemCommand({
          TableName: tableName,
          Item: {
            pk: s(conversationKey(conversationId)),
            sk: s(messageKey(message.id)),
            ...messageItem(message),
          },
        }),
      );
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
            ":expiresAt": n(Math.floor(expiresAt.getTime() / 1000)),
          },
        }),
      );
    },
  };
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
    endReason: str(item, "endReason") as EndReason,
  };
}
