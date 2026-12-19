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

import type { Refusal } from "@poc/tools";
import type { Unanswered } from "@poc/tools/client";

import { conversationDays, titleLength, type UnansweredApp } from "../index.ts";
import { updatedIndex } from "../infra.ts";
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
  /**
   * The browser's time zone when it was sent, by its IANA name, which its
   * context line's date is worked out in: UTC for one the server didn't
   * know, and absent from a message saved before zones were kept.
   */
  timeZone?: string;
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
  /**
   * The input tokens of its last model call, cached or not: what the
   * Conversation cap reads, where `usage` is the sum of every call's.
   * Absent on a reply kept before replies made several model calls.
   */
  lastCallInput?: number;
  endReason: EndReason;
  /** Set when its last model call ran out of output tokens mid-text. */
  cutOff?: true;
  /**
   * The Apps that answered its tool calls, with a result or a refusal, by
   * slug, in the order first called: none where no App did.
   */
  apps?: string[];
  /**
   * The Apps that didn't answer one, and which of them were in
   * Maintenance: none where every App asked answered.
   */
  unanswered?: UnansweredApp[];
}

/**
 * One tool call of a reply, kept in full with its Conversation and deleted
 * with it. Never sent to the panel, and never logged.
 */
export interface StoredToolCall {
  /** A ULID, so a Conversation's calls read back in the order made. */
  id: string;
  /** The reply it was made for: that reply's message id. */
  replyId: string;
  /** Which of the reply's model calls asked for it, from 0. */
  turn: number;
  /** The model's own id for the call. */
  callId: string;
  /** The Tool's App, by slug, and its name within that App. */
  app: string;
  tool: string;
  /**
   * Set when the Tool said its results carry Holidays' data, whatever this
   * call came to: what a lapsed HolidayAPI licence deletes the Conversation
   * for (`deleteHolidaysConversations`).
   */
  carriesHolidays?: true;
  input: unknown;
  /**
   * What it came to: the Tool's result, its refusal, or, where the App
   * gave neither, the kind of non-answer (`@poc/tools/client`'s
   * `Unanswered`). For a Tool that acts, the id of the Proposal it made.
   */
  answer:
    | { result: unknown }
    | { refusal: Refusal }
    | { unanswered: Unanswered["kind"] }
    | { proposalId: string };
  /** When it was fetched, ISO 8601. */
  fetched: string;
}

/**
 * A Proposal as it's kept, in its Conversation's partition and deleted
 * with it: what a Tool that acts said it would do, which nothing does
 * until the User confirms. Never sent to the panel whole.
 */
export type StoredProposal = StoredProposalFields & StoredProposalState;

/** What every Proposal kept carries, whatever its state. */
export interface StoredProposalFields {
  /** A ULID: also the id of the tool call that made it. */
  id: string;
  /** The reply that made it: that reply's message id. */
  replyId: string;
  /** The Tool's App, by slug, and its name within that App. */
  app: string;
  tool: string;
  /** The App's heading for what the Tool does. */
  action: string;
  /** The exact input the model gave, which is what would be done. */
  input: unknown;
  /** The App's summary of what it would do, and its fingerprint of it. */
  summary: string;
  fingerprint: string;
  /**
   * Where the App said it could be looked for once done, as the App sent
   * it: shown only if it's a Shell path inside the App (`proposals.ts`'
   * `linkIn`).
   */
  link?: string;
  /** When the User's Confirm last asked the App, ISO 8601. */
  asked?: string;
  /**
   * The `sid` of the Session it was made in, the only one it waits in. One
   * made in a Session with no `sid` has none, and never waits.
   */
  sid?: string;
  /** The Impersonator's `sub`, when made during an Impersonation. */
  impersonatorSub?: string;
  /** When it was made, ISO 8601. */
  created: string;
}

/**
 * Where a kept Proposal stands: `to confirm` until the User cancels it,
 * sends another message, or confirms it, which makes it `asking` until its
 * `outcome` is known, when it takes the outcome's own state. One put `out
 * of date` before it was confirmed has no outcome. A Proposal still `to
 * confirm` may have stopped waiting all the same, and one still `asking`
 * may have been given up on (`proposals.ts`' `shownProposal`).
 *
 * The state is kept beside the outcome, though the outcome repeats it,
 * since the store's conditional writes read it alone.
 */
export type StoredProposalState =
  | {
      state: "to confirm" | "asking" | "cancelled" | "out of date";
      outcome?: undefined;
    }
  | SettledProposal;

/** Where a Proposal settled by its outcome stands: at the outcome's state. */
export type SettledProposal = {
  [S in ProposalOutcome["state"]]: {
    state: S;
    outcome: Extract<ProposalOutcome, { state: S }>;
  };
}[ProposalOutcome["state"]];

/** A Proposal settled by `outcome`, as `settleProposal` keeps it. */
export const settledBy = (outcome: ProposalOutcome): SettledProposal =>
  // Each outcome's state is the one its settled Proposal stands at.
  ({ state: outcome.state, outcome }) as SettledProposal;

/**
 * What a confirmed Proposal came to:
 *
 * - `done`, with the Tool's `result`;
 * - `not done`, where the App answered that it did nothing: `refused` with
 *   the Tool's own `reason`; `cannot`, the Tool gone, the User's access
 *   lost, or a refusal that isn't the Tool's own words for the User;
 *   `unavailable`, in Maintenance or with FGA not answering it before it
 *   began; or `signed out`;
 * - `out of date`, where the App would no longer do what was shown, with
 *   its summary now as `changedTo`;
 * - `unknown`, where the App gave no answer that says what it did, so it
 *   may have done it.
 */
export type ProposalOutcome =
  | { state: "done"; result: unknown }
  | { state: "not done"; why: "refused"; reason: string }
  | { state: "not done"; why: "cannot" | "unavailable" | "signed out" }
  | { state: "out of date"; changedTo: string }
  | { state: "unknown" };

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
 *
 * A Conversation whose last message (its `updated`) is over
 * `conversationDays` old is gone, whether or not the daily job has deleted
 * it yet: it isn't found or listed, and nothing can be added to it.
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
   * Deletes `userSub`'s Conversation `id` and everything in it, its
   * messages and tool calls, for good. The Conversation goes first, so nothing can be added to it once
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
  /**
   * Keeps `call` in `userSub`'s Conversation `conversationId`'s partition,
   * only if the Conversation still exists: false if it's gone (deleted
   * while its reply was running), when nothing is kept.
   */
  addToolCall(
    userSub: string,
    conversationId: string,
    call: StoredToolCall,
  ): Promise<boolean>;
  /** A Conversation's tool calls, of every reply, oldest first. */
  toolCalls(conversationId: string): Promise<StoredToolCall[]>;
  /**
   * Keeps `proposal` in `userSub`'s Conversation `conversationId`'s
   * partition, only if the Conversation still exists: false if it's gone.
   */
  addProposal(
    userSub: string,
    conversationId: string,
    proposal: StoredProposal,
  ): Promise<boolean>;
  /** A Conversation's Proposals, of every reply, oldest first. */
  proposals(conversationId: string): Promise<StoredProposal[]>;
  /**
   * Moves the Conversation's Proposal `id` from `to confirm` to `state`:
   * false if it wasn't `to confirm`, when nothing changes.
   */
  endProposal(
    conversationId: string,
    id: string,
    state: "cancelled" | "out of date",
  ): Promise<boolean>;
  /**
   * Moves the Conversation's Proposal `from` to `asking`, asked at `asked`:
   * false if it's no longer as `from` was read, in its `state` and when it
   * was last `asked`, when nothing changes. So of two Confirms, one asks.
   */
  askProposal(
    conversationId: string,
    from: Pick<StoredProposal, "id" | "state" | "asked">,
    asked: string,
  ): Promise<boolean>;
  /**
   * Keeps what the Confirm that asked at `asked` came to: false if the
   * Proposal isn't `asking` since then, when nothing changes.
   */
  settleProposal(
    conversationId: string,
    id: string,
    asked: string,
    outcome: ProposalOutcome,
  ): Promise<boolean>;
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

/**
 * What each kind of key begins with, before the id it's made from: a
 * User's partition, and the `sk` of a Conversation, a message, a tool
 * call, a Proposal and a Daily limit counter. A Conversation's partition is
 * its `sk`.
 */
export const keyPrefixes = {
  user: "USER#",
  conversation: "CONV#",
  message: "MSG#",
  toolCall: "TOOL#",
  proposal: "PROPOSAL#",
  day: "DAY#",
} as const;

export const userKey = (userSub: string) => `${keyPrefixes.user}${userSub}`;
const conversationKey = (id: string) => `${keyPrefixes.conversation}${id}`;
const messageKey = (id: string) => `${keyPrefixes.message}${id}`;
const toolCallKey = (id: string) => `${keyPrefixes.toolCall}${id}`;
const proposalKey = (id: string) => `${keyPrefixes.proposal}${id}`;
const dayKey = (day: string) => `${keyPrefixes.day}${day}`;
const replyingKey = "REPLYING";

/** A time as DynamoDB's TTL keeps it: whole seconds since the epoch. */
const epochSeconds = (time: Date) => Math.floor(time.getTime() / 1000);

const s = (value: string): AttributeValue => ({ S: value });
const n = (value: number): AttributeValue => ({ N: String(value) });

export type Item = Record<string, AttributeValue>;

const str = (item: Item, name: string) => item[name]?.S ?? "";
const num = (item: Item, name: string) => Number(item[name]?.N ?? 0);

/**
 * The `updated` a Conversation must have reached to be kept at `now`: one
 * last used before it is past its `conversationDays`.
 */
export function keptSince(now: Date): string {
  return new Date(now.getTime() - conversationDays * dayMs).toISOString();
}

const dayMs = 24 * 60 * 60 * 1000;

/** A Conversation's title, cut from the message that begins it. */
export const titleOf = (text: string) =>
  [...text.trim()].slice(0, titleLength).join("");

/** The most deletes one BatchWriteItem takes. */
export const deletesAtOnce = 25;

/** The longest wait before asking again for deletes DynamoDB put off, in ms. */
const longestWaitMs = 2000;

/**
 * Deletes the items with the keys `keys` (each item's `pk` and `sk`),
 * however many, in batches. It needs `dynamodb:BatchWriteItem`. What
 * DynamoDB puts off, throttled, is asked for again after a wait that
 * doubles each time.
 */
export async function deleteKeys(
  client: DynamoDBClient,
  tableName: string,
  keys: Item[],
): Promise<void> {
  for (let from = 0; from < keys.length; from += deletesAtOnce) {
    let deletes = keys
      .slice(from, from + deletesAtOnce)
      .map(({ pk, sk }) => ({ DeleteRequest: { Key: { pk, sk } as Item } }));
    for (let waitMs = 50; ; waitMs = Math.min(waitMs * 2, longestWaitMs)) {
      const { UnprocessedItems } = await client.send(
        new BatchWriteItemCommand({ RequestItems: { [tableName]: deletes } }),
      );
      deletes = (UnprocessedItems?.[tableName] ?? []).flatMap(
        ({ DeleteRequest }) =>
          DeleteRequest?.Key
            ? [{ DeleteRequest: { Key: DeleteRequest.Key } }]
            : [],
      );
      if (deletes.length === 0) break;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

/**
 * Deletes everything in the partition `pk`, as a Conversation's messages,
 * tool calls and Proposals are in its own, a page at a time. `remove` deletes a
 * page's keys: in batches, unless the caller may only delete one by one.
 */
export async function deletePartition(
  client: DynamoDBClient,
  tableName: string,
  pk: string,
  remove: (keys: Item[]) => Promise<unknown> = (keys) =>
    deleteKeys(client, tableName, keys),
): Promise<void> {
  for (;;) {
    const { Items = [] } = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": s(pk) },
        ProjectionExpression: "pk, sk",
        ConsistentRead: true,
        Limit: deletesAtOnce,
      }),
    );
    if (Items.length === 0) return;
    await remove(Items);
  }
}

/**
 * The store on the Assistant's DynamoDB table (`assistantTable`). `now` is
 * its clock, which it tells a Conversation past its days by.
 */
export function dynamoConversationStore(
  client: DynamoDBClient,
  tableName: string,
  { now = () => new Date() }: { now?: () => Date } = {},
): ConversationStore {
  /** The `updated` a Conversation must have reached to be kept now. */
  const kept = () => keptSince(now());

  /**
   * Marks `userSub`'s Conversation `id` used at `updated`, if it exists
   * and isn't past its days.
   */
  const touch = (userSub: string, id: string, updated: string) => ({
    TableName: tableName,
    Key: { pk: s(userKey(userSub)), sk: s(conversationKey(id)) },
    UpdateExpression: "SET updated = :updated",
    ConditionExpression: "attribute_exists(pk) AND updated >= :kept",
    ExpressionAttributeValues: {
      ":updated": s(updated),
      ":kept": s(kept()),
    },
  });

  /**
   * Puts `item` in a Conversation's partition, in one transaction with a
   * check that `userSub`'s Conversation `id` still has its row: false, and
   * nothing put, if it's gone. Every delete of a Conversation takes its row
   * first, so nothing is left in the partition of one that's gone.
   */
  async function addIfThere(
    userSub: string,
    id: string,
    item: Item,
  ): Promise<boolean> {
    try {
      await client.send(
        new TransactWriteItemsCommand({
          TransactItems: [
            {
              ConditionCheck: {
                TableName: tableName,
                Key: { pk: s(userKey(userSub)), sk: s(conversationKey(id)) },
                ConditionExpression: "attribute_exists(pk)",
              },
            },
            { Put: { TableName: tableName, Item: item } },
          ],
        }),
      );
      return true;
    } catch (error) {
      if (conversationGone(error)) return false;
      throw error;
    }
  }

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
      if (!Item || str(Item, "updated") < kept()) return undefined;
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
            IndexName: updatedIndex,
            KeyConditionExpression: "pk = :pk AND updated >= :kept",
            ExpressionAttributeValues: {
              ":pk": s(userKey(userSub)),
              ":kept": s(kept()),
            },
            ScanIndexForward: false,
            ExclusiveStartKey: start,
          }),
        );
        conversations.push(
          ...Items.map((item) => ({
            id: str(item, "sk").slice(keyPrefixes.conversation.length),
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
      // Then everything in its partition: its messages, tool calls and
      // Proposals.
      await deletePartition(client, tableName, conversationKey(id));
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
        if (conversationGone(error)) return false;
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
              ":msg": s(keyPrefixes.message),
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

    addToolCall(userSub, conversationId, call) {
      return addIfThere(userSub, conversationId, {
        pk: s(conversationKey(conversationId)),
        sk: s(toolCallKey(call.id)),
        ...toolCallItem(call),
      });
    },

    async toolCalls(conversationId) {
      const calls: StoredToolCall[] = [];
      let start: Item | undefined;
      do {
        const { Items = [], LastEvaluatedKey } = await client.send(
          new QueryCommand({
            TableName: tableName,
            KeyConditionExpression: "pk = :pk AND begins_with(sk, :tool)",
            ExpressionAttributeValues: {
              ":pk": s(conversationKey(conversationId)),
              ":tool": s(keyPrefixes.toolCall),
            },
            ConsistentRead: true,
            ExclusiveStartKey: start,
          }),
        );
        calls.push(...Items.map(toolCallFrom));
        start = LastEvaluatedKey;
      } while (start);
      return calls;
    },

    addProposal(userSub, conversationId, proposal) {
      return addIfThere(userSub, conversationId, {
        pk: s(conversationKey(conversationId)),
        sk: s(proposalKey(proposal.id)),
        ...proposalItem(proposal),
      });
    },

    async proposals(conversationId) {
      const proposals: StoredProposal[] = [];
      let start: Item | undefined;
      do {
        const { Items = [], LastEvaluatedKey } = await client.send(
          new QueryCommand({
            TableName: tableName,
            KeyConditionExpression: "pk = :pk AND begins_with(sk, :proposal)",
            ExpressionAttributeValues: {
              ":pk": s(conversationKey(conversationId)),
              ":proposal": s(keyPrefixes.proposal),
            },
            ConsistentRead: true,
            ExclusiveStartKey: start,
          }),
        );
        proposals.push(...Items.map(proposalFrom));
        start = LastEvaluatedKey;
      } while (start);
      return proposals;
    },

    async endProposal(conversationId, id, state) {
      return unlessConditionFails(
        client.send(
          new UpdateItemCommand({
            TableName: tableName,
            Key: {
              pk: s(conversationKey(conversationId)),
              sk: s(proposalKey(id)),
            },
            UpdateExpression: "SET #state = :state",
            ConditionExpression: "#state = :waiting",
            ExpressionAttributeNames: { "#state": "state" },
            ExpressionAttributeValues: {
              ":state": s(state),
              ":waiting": s("to confirm" satisfies StoredProposal["state"]),
            },
          }),
        ),
      );
    },

    async askProposal(conversationId, from, asked) {
      return unlessConditionFails(
        client.send(
          new UpdateItemCommand({
            TableName: tableName,
            Key: {
              pk: s(conversationKey(conversationId)),
              sk: s(proposalKey(from.id)),
            },
            UpdateExpression:
              "SET #state = :asking, asked = :asked REMOVE outcome",
            ConditionExpression: `#state = :from AND ${from.asked ? "asked = :was" : "attribute_not_exists(asked)"}`,
            ExpressionAttributeNames: { "#state": "state" },
            ExpressionAttributeValues: {
              ":asking": s("asking" satisfies StoredProposal["state"]),
              ":asked": s(asked),
              ":from": s(from.state),
              ...(from.asked && { ":was": s(from.asked) }),
            },
          }),
        ),
      );
    },

    async settleProposal(conversationId, id, asked, outcome) {
      return unlessConditionFails(
        client.send(
          new UpdateItemCommand({
            TableName: tableName,
            Key: {
              pk: s(conversationKey(conversationId)),
              sk: s(proposalKey(id)),
            },
            UpdateExpression: "SET #state = :state, outcome = :outcome",
            ConditionExpression: "#state = :asking AND asked = :asked",
            ExpressionAttributeNames: { "#state": "state" },
            ExpressionAttributeValues: {
              ":state": s(outcome.state),
              ":outcome": s(JSON.stringify(outcome)),
              ":asking": s("asking" satisfies StoredProposal["state"]),
              ":asked": s(asked),
            },
          }),
        ),
      );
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

/**
 * Whether `error` is a transaction cancelled by its first item's condition:
 * the one that asks for the Conversation's row.
 */
function conversationGone(error: unknown): boolean {
  return (
    error instanceof TransactionCanceledException &&
    error.CancellationReasons?.[0]?.Code === "ConditionalCheckFailed"
  );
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
      ...(message.timeZone && { timeZone: s(message.timeZone) }),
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
    ...(message.lastCallInput !== undefined && {
      lastCallInput: n(message.lastCallInput),
    }),
    endReason: s(message.endReason),
    ...(message.cutOff && { cutOff: { BOOL: true } }),
    ...(message.apps?.length && { apps: { L: message.apps.map(s) } }),
    ...(message.unanswered?.length && {
      unanswered: {
        L: message.unanswered.map(({ app, maintenance }) => ({
          M: {
            app: s(app),
            ...(maintenance && { maintenance: { BOOL: true } }),
          },
        })),
      },
    }),
  };
}

function messageFrom(item: Item): Message {
  const id = str(item, "sk").slice(keyPrefixes.message.length);
  const common = { id, text: str(item, "text"), created: str(item, "created") };
  if (str(item, "role") === "user") {
    return {
      ...common,
      role: "user",
      app: str(item, "app"),
      location: str(item, "location"),
      pageTitle: str(item, "pageTitle"),
      ...(item.timeZone && { timeZone: str(item, "timeZone") }),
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
    ...(item.lastCallInput && { lastCallInput: num(item, "lastCallInput") }),
    endReason: str(item, "endReason") as EndReason,
    ...(item.cutOff?.BOOL && { cutOff: true as const }),
    ...(item.apps?.L && { apps: item.apps.L.map((app) => app.S ?? "") }),
    ...(item.unanswered?.L && {
      unanswered: item.unanswered.L.map(({ M }): UnansweredApp => ({
        app: M?.app?.S ?? "",
        ...(M?.maintenance?.BOOL && { maintenance: true }),
      })),
    }),
  };
}

/**
 * The attribute a tool call's item has, true, when its Tool said its
 * results carry Holidays' data, and no other item has.
 */
export const carriesHolidays = "carriesHolidays";

/** A tool call's item: its input and answer as JSON, whatever their shape. */
function toolCallItem(call: StoredToolCall): Item {
  return {
    replyId: s(call.replyId),
    turn: n(call.turn),
    callId: s(call.callId),
    app: s(call.app),
    tool: s(call.tool),
    ...(call.carriesHolidays && { [carriesHolidays]: { BOOL: true } }),
    input: s(JSON.stringify(call.input ?? null)),
    answer: s(JSON.stringify(call.answer)),
    fetched: s(call.fetched),
  };
}

function toolCallFrom(item: Item): StoredToolCall {
  return {
    id: str(item, "sk").slice(keyPrefixes.toolCall.length),
    replyId: str(item, "replyId"),
    turn: num(item, "turn"),
    callId: str(item, "callId"),
    app: str(item, "app"),
    tool: str(item, "tool"),
    ...(item[carriesHolidays]?.BOOL && { carriesHolidays: true as const }),
    input: JSON.parse(str(item, "input")) as unknown,
    answer: answerFrom(JSON.parse(str(item, "answer"))),
    fetched: str(item, "fetched"),
  };
}

/**
 * The kinds of non-answer a tool call kept before they were spelt as the
 * envelope spells them, and how they're spelt now.
 */
const respelt: Readonly<Record<string, Unanswered["kind"]>> = {
  "no-such-tool": "no_such_tool",
  "not-permitted": "not_permitted",
};

/** A tool call's answer, its kind of non-answer read in either spelling. */
function answerFrom(answer: unknown): StoredToolCall["answer"] {
  const stored = answer as StoredToolCall["answer"];
  if (!("unanswered" in stored)) return stored;
  return { unanswered: respelt[stored.unanswered] ?? stored.unanswered };
}

/**
 * A Proposal's item: its input as JSON, whatever its shape. It carries its
 * reply's id as `replyId`, as a tool call does, which is how erasing a User
 * finds it (`erase.ts`).
 */
function proposalItem(proposal: StoredProposal): Item {
  return {
    replyId: s(proposal.replyId),
    app: s(proposal.app),
    tool: s(proposal.tool),
    action: s(proposal.action),
    input: s(JSON.stringify(proposal.input ?? null)),
    summary: s(proposal.summary),
    fingerprint: s(proposal.fingerprint),
    ...(proposal.link && { link: s(proposal.link) }),
    state: s(proposal.state),
    ...(proposal.asked && { asked: s(proposal.asked) }),
    ...(proposal.outcome && { outcome: s(JSON.stringify(proposal.outcome)) }),
    ...(proposal.sid && { sid: s(proposal.sid) }),
    ...(proposal.impersonatorSub && {
      impersonatorSub: s(proposal.impersonatorSub),
    }),
    created: s(proposal.created),
  };
}

function proposalFrom(item: Item): StoredProposal {
  return {
    id: str(item, "sk").slice(keyPrefixes.proposal.length),
    replyId: str(item, "replyId"),
    app: str(item, "app"),
    tool: str(item, "tool"),
    action: str(item, "action"),
    input: JSON.parse(str(item, "input")) as unknown,
    summary: str(item, "summary"),
    fingerprint: str(item, "fingerprint"),
    ...(item.link && { link: str(item, "link") }),
    // Settled by one write of both, so they agree.
    ...({
      state: str(item, "state"),
      ...(item.outcome && {
        outcome: JSON.parse(str(item, "outcome")) as ProposalOutcome,
      }),
    } as StoredProposalState),
    ...(item.asked && { asked: str(item, "asked") }),
    ...(item.sid && { sid: str(item, "sid") }),
    ...(item.impersonatorSub && {
      impersonatorSub: str(item, "impersonatorSub"),
    }),
    created: str(item, "created"),
  };
}
