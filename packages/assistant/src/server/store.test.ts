import { UpdateItemCommand } from "@aws-sdk/client-dynamodb";
import { beforeAll, describe, expect, it } from "vitest";

import { localTable } from "../testing/index.ts";
import type { StoredToolCall } from "./store.ts";

const { store, client, tableName, ready } = localTable();
beforeAll(() => ready);

const created = "2026-12-01T10:00:00.000Z";

describe("a stored tool call", () => {
  it.each([
    ["not-permitted", "not_permitted"],
    ["no-such-tool", "no_such_tool"],
    ["unavailable", "unavailable"],
  ] as const)(
    "reads the kind of non-answer kept as %s as %s",
    async (kept, read) => {
      const conversationId = `01J${crypto.randomUUID()}`;
      await store.createConversation({
        id: conversationId,
        userSub: "auth0|alice",
        title: "Hello",
        created,
        updated: created,
      });
      const call: StoredToolCall = {
        id: "01JTOOL",
        replyId: "01JREPLY",
        turn: 0,
        callId: "call-1",
        app: "worker",
        tool: "find_workers",
        input: {},
        answer: { unanswered: "unavailable" },
        fetched: created,
      };
      expect(await store.addToolCall("auth0|alice", conversationId, call)).toBe(
        true,
      );
      // As a call kept before the kinds were spelt as the envelope spells them.
      await client.send(
        new UpdateItemCommand({
          TableName: tableName,
          Key: {
            pk: { S: `CONV#${conversationId}` },
            sk: { S: `TOOL#${call.id}` },
          },
          UpdateExpression: "SET answer = :answer",
          ExpressionAttributeValues: {
            ":answer": { S: JSON.stringify({ unanswered: kept }) },
          },
        }),
      );

      const [stored] = await store.toolCalls(conversationId);
      expect(stored?.answer).toEqual({ unanswered: read });
    },
  );
});
