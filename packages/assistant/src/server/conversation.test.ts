import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import { parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader } from "./conversation.ts";
import { repliesAction } from "./replies.ts";

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const shellUrl = "https://poc.example";
const now = new Date("2026-12-20T10:00:00.000Z");

function signedIn(user = bob) {
  const context = new RouterContextProvider();
  context.set(sidContext, "sid-1");
  context.set(userContext, user);
  context.set(impersonationContext, { offered: false });
  return context;
}

const post = (body: unknown) =>
  new Request(`${shellUrl}/assistant/replies`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: shellUrl },
    body: JSON.stringify(body),
  });

describe("GET /assistant/conversations/:id", () => {
  it("says whether a reply is in flight for the Conversation", async () => {
    const model = fakeModel({ reply: "Done." });
    model.hold();
    const replies = repliesAction({ store, model, now: () => now, shellUrl });
    const load = conversationLoader({ store, now: () => now });
    const response = await replies({
      request: post({
        text: "Hello",
        app: "worker",
        location: "/",
        pageTitle: "Worker",
      }),
      context: signedIn(),
    });
    const events = parseReplyEvents(response.body!);
    const { value: first } = await events.next();
    const id = (first as { id: string }).id;

    const during = await load({ params: { id }, context: signedIn() });
    expect(during.status).toBe(200);
    expect(await during.json()).toMatchObject({
      id,
      title: "Hello",
      replying: true,
      messages: [{ role: "user", text: "Hello" }],
    });

    model.release();
    for await (const event of events) void event;
    const after = await load({ params: { id }, context: signedIn() });
    expect(await after.json()).toMatchObject({
      replying: false,
      messages: [
        { role: "user", text: "Hello" },
        { role: "assistant", text: "Done.", endReason: "complete" },
      ],
    });

    const theirs = await load({ params: { id }, context: signedIn(alice) });
    expect(theirs.status).toBe(404);
  });
});
