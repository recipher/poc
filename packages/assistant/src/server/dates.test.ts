import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { monotonicFactory } from "ulid";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { defaultLimits } from "./limits.ts";
import { systemPrompt } from "./prompt.ts";
import { repliesAction } from "./replies.ts";

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob-dates", name: "Bob", email: "bob@example.com" };
const shellUrl = "https://poc.example";

function signedIn() {
  const context = new RouterContextProvider();
  context.set(sidContext, "sid-1");
  context.set(userContext, bob);
  context.set(impersonationContext, { offered: false });
  return context;
}

const fromWorker = { app: "worker", location: "/jobs/42", pageTitle: "Job 42" };

/** The Assistant's replies route, at a clock the test can move. */
function setUp(at: string, model = fakeModel({ reply: "Sure." })) {
  const clock = { now: new Date(at) };
  const action = repliesAction({
    store,
    model,
    limits: defaultLimits,
    now: () => clock.now,
    shellUrl,
  });
  /** Posts a message, reads its reply to the end and returns the Conversation's id. */
  async function send(body: Record<string, unknown>): Promise<string> {
    const response = await action({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({ ...fromWorker, ...body }),
      }),
      context: signedIn(),
    });
    expect(response.status).toBe(200);
    const events: ReplyEvent[] = [];
    for await (const event of parseReplyEvents(response.body!)) {
      events.push(event);
    }
    return (events[0] as { id: string }).id;
  }
  return { send, model, clock };
}

/** What the model was given as the User's turns, in its latest call. */
const userTurns = (model: ReturnType<typeof fakeModel>) =>
  model.requests
    .at(-1)!
    .turns.filter((turn) => turn.role === "user")
    .map((turn) => turn.text);

describe("the date on a User message's context line", () => {
  it("is the date where the User is, when their zone is ahead of UTC", async () => {
    // Half past midnight on Saturday in Auckland (UTC+13).
    const { send, model } = setUp("2026-12-18T11:30:00.000Z");

    await send({ text: "What's on next week?", timeZone: "Pacific/Auckland" });

    expect(userTurns(model)).toEqual([
      '[Sat 19 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nWhat\'s on next week?',
    ]);
  });

  it("is the date where the User is, when their zone is behind UTC", async () => {
    // Ten in the evening on Friday in Bogotá (UTC-5).
    const { send, model } = setUp("2026-12-19T03:00:00.000Z");

    await send({ text: "Am I off tomorrow?", timeZone: "America/Bogota" });

    expect(userTurns(model)).toEqual([
      '[Fri 18 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nAm I off tomorrow?',
    ]);
  });

  it("stores the zone on the message and never tells the model its name", async () => {
    const { send, model } = setUp("2026-12-19T03:00:00.000Z");

    const id = await send({ text: "Hello", timeZone: "America/Bogota" });

    const [message] = await store.messages(id);
    expect(message).toMatchObject({ role: "user", timeZone: "America/Bogota" });
    const [request] = model.requests;
    expect(JSON.stringify(request)).not.toMatch(/Bogota/i);
    expect(request.system).toBe(systemPrompt);
  });

  it.each([
    ["an unknown zone", "Mars/Olympus_Mons"],
    ["a zone that isn't text", 42],
    ["no zone", undefined],
  ])("falls back to UTC for %s", async (_, timeZone) => {
    const { send, model } = setUp("2026-12-19T03:00:00.000Z");

    const id = await send({ text: "Hello", timeZone });

    expect(userTurns(model)).toEqual([
      '[Sat 19 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nHello',
    ]);
    const [message] = await store.messages(id);
    expect(message).toMatchObject({ role: "user", timeZone: "UTC" });
  });

  it("gives a message from before zones were stored its date in UTC", async () => {
    const { send, model } = setUp("2026-12-21T09:00:00.000Z");
    const id = monotonicFactory()(Date.parse("2026-12-01T00:00:00.000Z"));
    const created = "2026-12-01T23:30:00.000Z";
    await store.createConversation({
      id,
      userSub: bob.id,
      title: "Old",
      created,
      updated: created,
    });
    // As v1 saved it: no zone, though it was sent on Wednesday in Auckland.
    await store.addMessage(bob.id, id, {
      id: monotonicFactory()(Date.parse(created)),
      role: "user",
      text: "An old question",
      created,
      ...fromWorker,
    });

    await send({ conversationId: id, text: "A new one", timeZone: "UTC" });

    expect(userTurns(model)).toEqual([
      '[Tue 1 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nAn old question\n\n' +
        '[Mon 21 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nA new one',
    ]);
  });

  it("keeps each message's own date as the Conversation goes on", async () => {
    const { send, model, clock } = setUp("2026-12-18T16:00:00.000Z");
    const conversationId = await send({
      text: "One",
      timeZone: "Europe/London",
    });

    clock.now = new Date("2026-12-21T09:00:00.000Z");
    await send({ conversationId, text: "Two", timeZone: "Europe/London" });

    expect(userTurns(model)).toEqual([
      '[Fri 18 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nOne',
      '[Mon 21 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nTwo',
    ]);
  });

  it("reuses the original message's date and zone on Try again", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = fakeModel({ reply: "Part of a reply." });
    model.fail(2);
    const { send, clock } = setUp("2026-12-19T03:00:00.000Z", model);
    const conversationId = await send({
      text: "Am I off tomorrow?",
      timeZone: "America/Bogota",
    });

    // Tried again the next day, from a browser now in Auckland.
    clock.now = new Date("2026-12-20T03:00:00.000Z");
    await send({
      conversationId,
      retry: true,
      text: "Am I off tomorrow?",
      timeZone: "Pacific/Auckland",
    });

    expect(userTurns(model)).toEqual([
      '[Fri 18 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nAm I off tomorrow?',
    ]);
    const [message] = await store.messages(conversationId);
    expect(message).toMatchObject({ timeZone: "America/Bogota" });
    expect(error).toHaveBeenCalled();
  });
});
