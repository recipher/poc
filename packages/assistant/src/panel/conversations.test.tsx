import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationDetail, ConversationList } from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

/** The header's button and the panel, as the Shell's layout places them. */
function Shell() {
  const { button, panel } = useAssistantPanel("worker");
  return (
    <>
      <AssistantButton assistant={button} />
      {panel}
    </>
  );
}

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const holiday: ConversationDetail = {
  id: "c2",
  title: "Booking a holiday",
  messages: [
    {
      id: "m1",
      role: "user",
      text: "How do I book a holiday?",
      created: minutesAgo(5),
      app: "account",
      location: "/accounts",
      pageTitle: "Accounts",
    },
    {
      id: "m2",
      role: "assistant",
      text: "Open Holidays and choose Book.",
      created: minutesAgo(5),
      endReason: "complete",
    },
  ],
  replying: false,
};

const dailyLimit = { percentUsed: 0, resetsAt: "2026-12-21T00:00:00.000Z" };

const list: ConversationList = {
  conversations: [
    { id: "c2", title: "Booking a holiday", updated: minutesAgo(5) },
    { id: "c1", title: "Adding a Worker", updated: minutesAgo(3 * 24 * 60) },
  ],
  dailyLimit,
};

/**
 * The Assistant's routes stubbed behind `fetch`: the list, each
 * Conversation by id (404 for any other), and the reply route, whose
 * stream the test feeds with `send` and ends with `end`.
 */
function stubRoutes({
  conversations = list,
  details = [holiday],
}: { conversations?: ConversationList; details?: ConversationDetail[] } = {}) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const path = String(input);
    if (path === "/assistant/conversations") {
      return Response.json(conversations);
    }
    if (path.startsWith("/assistant/conversations/")) {
      const id = decodeURIComponent(path.split("/").at(-1)!);
      const detail = details.find((conversation) => conversation.id === id);
      return detail
        ? Response.json(detail)
        : Response.json({ error: "not-found" }, { status: 404 });
    }
    if (path === "/assistant/replies" && init?.method === "POST") {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c;
        },
      });
      return new Response(body, {
        headers: { "Content-Type": "text/event-stream" },
      });
    }
    return new Response(null, { status: 500 });
  });
  vi.stubGlobal("fetch", fetch);
  return {
    fetch,
    send(event: ReplyEvent) {
      controller.enqueue(encoder.encode(encodeReplyEvent(event)));
    },
    end() {
      controller.enqueue(
        encoder.encode(encodeReplyEvent({ type: "end", reason: "complete" })),
      );
      controller.close();
    },
    /** What the panel posted to the reply route, parsed, by order. */
    posted(n = 0) {
      const posts = fetch.mock.calls.filter(
        ([, init]) => init?.method === "POST",
      );
      return JSON.parse(String(posts[n][1]?.body));
    },
  };
}

beforeEach(() => {
  window.history.replaceState(null, "", "/worker/jobs/42");
  document.title = "Job 42";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openPanel() {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  return { user, panel: screen.getByRole("region", { name: "Assistant" }) };
}

const title = (panel: HTMLElement) => within(panel).getByRole("heading");

describe("the Assistant's Conversations", () => {
  it("lists the User's Conversations, newest first, with how long ago each was used", async () => {
    stubRoutes();
    const { user, panel } = await openPanel();

    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    expect(title(panel)).toHaveTextContent("Conversations");
    const rows = await within(panel).findAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "Booking a holiday5 minutes ago",
      "Adding a Worker3 days ago",
    ]);
    expect(
      within(panel).queryByRole("textbox", { name: "Message" }),
    ).not.toBeInTheDocument();
  });

  it("says when there are no Conversations yet", async () => {
    stubRoutes({ conversations: { conversations: [], dailyLimit } });
    const { user, panel } = await openPanel();

    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    expect(
      await within(panel).findByText("No Conversations yet."),
    ).toBeInTheDocument();
  });

  it("goes back to the chat from the list with the back arrow", async () => {
    stubRoutes();
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    await user.click(within(panel).getByRole("button", { name: "Back" }));

    expect(title(panel)).toHaveTextContent("Assistant");
    expect(
      within(panel).getByRole("textbox", { name: "Message" }),
    ).toBeInTheDocument();
  });

  it("opens a Conversation from the list in the chat, and carries it on", async () => {
    const routes = stubRoutes();
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    await user.click(
      await within(panel).findByRole("button", { name: /Booking a holiday/ }),
    );

    expect(title(panel)).toHaveTextContent("Booking a holiday");
    const sent = await within(panel).findByText("How do I book a holiday?");
    expect(sent.closest("li")).toHaveTextContent("Account · /accounts");
    expect(
      within(panel).getByText("Open Holidays and choose Book."),
    ).toBeInTheDocument();

    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "And cancel one?{Enter}",
    );
    expect(routes.posted()).toEqual({
      conversationId: "c2",
      text: "And cancel one?",
      app: "worker",
      location: "/jobs/42",
      pageTitle: "Job 42",
    });
    routes.send({ type: "conversation", id: "c2", title: "Booking a holiday" });
    routes.send({ type: "text", text: "Choose Cancel." });
    routes.end();
    expect(
      await within(panel).findByText("Choose Cancel."),
    ).toBeInTheDocument();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(4);
  });

  it("clears to an empty Conversation on New Conversation, which the next message starts", async () => {
    const routes = stubRoutes();
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );
    await user.click(
      await within(panel).findByRole("button", { name: /Booking a holiday/ }),
    );
    await within(panel).findByText("How do I book a holiday?");

    await user.click(
      within(panel).getByRole("button", { name: "New Conversation" }),
    );

    expect(title(panel)).toHaveTextContent("Assistant");
    expect(panel).toHaveTextContent(
      "Ask the Assistant anything. It knows which App you’re in.",
    );
    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Something else{Enter}",
    );
    expect(routes.posted()).not.toHaveProperty("conversationId");
  });

  it("keeps a reply still streaming out of the New Conversation", async () => {
    const routes = stubRoutes();
    const { user, panel } = await openPanel();
    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "First{Enter}",
    );

    await user.click(
      within(panel).getByRole("button", { name: "New Conversation" }),
    );
    routes.send({ type: "conversation", id: "c9", title: "First" });
    routes.send({ type: "text", text: "Late words." });
    routes.end();

    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Second",
    );
    await vi.waitFor(() =>
      expect(within(panel).getByRole("button", { name: "Send" })).toBeEnabled(),
    );
    expect(title(panel)).toHaveTextContent("Assistant");
    expect(panel).not.toHaveTextContent("Late words.");
    await user.keyboard("{Enter}");
    expect(routes.posted(1)).not.toHaveProperty("conversationId");
  });

  it("starts a New Conversation from the list, back in the chat", async () => {
    stubRoutes();
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    await user.click(
      within(panel).getByRole("button", { name: "New Conversation" }),
    );

    expect(
      within(panel).getByRole("textbox", { name: "Message" }),
    ).toBeInTheDocument();
  });

  it("shows the empty state for a Conversation that's gone", async () => {
    stubRoutes({ details: [] });
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    await user.click(
      await within(panel).findByRole("button", { name: /Booking a holiday/ }),
    );

    expect(
      await within(panel).findByText(
        "Ask the Assistant anything. It knows which App you’re in.",
      ),
    ).toBeInTheDocument();
    await vi.waitFor(() => expect(title(panel)).toHaveTextContent("Assistant"));
  });
});
