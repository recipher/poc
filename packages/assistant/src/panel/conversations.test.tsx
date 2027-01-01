import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationDetail, ConversationList } from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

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
  links: [],
  replying: false,
  full: false,
};

const dailyLimit = { percentUsed: 0, resetsAt: "2026-12-21T00:00:00.000Z" };

const list: ConversationList = {
  conversations: [
    { id: "c2", title: "Booking a holiday", updated: minutesAgo(5) },
    { id: "c1", title: "Adding a Worker", updated: minutesAgo(3 * 24 * 60) },
  ],
  dailyLimit,
  deletable: true,
};

function stubRoutes({
  conversations = list,
  details = [holiday],
  deleted = 204,
  replies,
}: {
  conversations?: ConversationList;
  details?: ConversationDetail[];
  deleted?: number;
  replies?: { error: string; status: number };
} = {}) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const path = String(input);
    if (path === "/assistant/conversations") {
      return Response.json(conversations);
    }
    if (
      path.startsWith("/assistant/conversations/") &&
      init?.method === "DELETE"
    ) {
      return deleted === 409
        ? Response.json({ error: "replying" }, { status: 409 })
        : new Response(null, { status: deleted });
    }
    if (path === "/assistant/replies" && replies) {
      return Response.json(
        { error: replies.error },
        { status: replies.status },
      );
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
    deletes() {
      return fetch.mock.calls
        .filter(([, init]) => init?.method === "DELETE")
        .map(([input]) => String(input));
    },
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

  it("says at the foot of the list how long Conversations are kept", async () => {
    stubRoutes();
    const { user, panel } = await openPanel();

    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    const rows = await within(panel).findAllByRole("listitem");
    const line = within(panel).getByText(
      "Conversations are deleted 90 days after their last message.",
    );
    expect(
      rows.at(-1)!.compareDocumentPosition(line) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("fetches the list once for the Daily limit and the Conversations view", async () => {
    const routes = stubRoutes();
    const { user, panel } = await openPanel();

    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    expect(await within(panel).findAllByRole("listitem")).toHaveLength(2);
    expect(
      routes.fetch.mock.calls.filter(
        ([input]) => String(input) === "/assistant/conversations",
      ),
    ).toHaveLength(1);
  });

  it("says when there are no Conversations yet", async () => {
    stubRoutes({
      conversations: { conversations: [], dailyLimit, deletable: true },
    });
    const { user, panel } = await openPanel();

    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    expect(
      await within(panel).findByText("No Conversations yet"),
    ).toBeInTheDocument();
  });

  it("says when they couldn't be loaded, and tries again", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { fetch } = stubRoutes();
    fetch.mockImplementationOnce(
      async () => new Response(null, { status: 500 }),
    );
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t load Conversations");
    expect(warn).toHaveBeenCalledOnce();
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await within(panel).findAllByRole("listitem")).toHaveLength(2);
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says how long Conversations are kept while there are none, too", async () => {
    stubRoutes({
      conversations: { conversations: [], dailyLimit, deletable: true },
    });
    const { user, panel } = await openPanel();

    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    const none = await within(panel).findByText("No Conversations yet");
    const line = within(panel).getByText(
      "Conversations are deleted 90 days after their last message.",
    );
    expect(
      none.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("mutes the Conversations button while there are none", async () => {
    stubRoutes({
      conversations: { conversations: [], dailyLimit, deletable: true },
    });
    const { panel } = await openPanel();
    const button = within(panel).getByRole("button", { name: "Conversations" });

    await vi.waitFor(() => expect(button).toHaveClass("text-muted-foreground"));
  });

  it("doesn't mute the Conversations button once there are some", async () => {
    const routes = stubRoutes();
    const { panel } = await openPanel();
    await vi.waitFor(() => expect(routes.fetch).toHaveBeenCalled());

    expect(
      within(panel).getByRole("button", { name: "Conversations" }),
    ).not.toHaveClass("text-muted-foreground");
  });

  it("goes back to the Conversation view from the list with the back arrow", async () => {
    stubRoutes();
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    await user.click(
      within(panel).getByRole("button", { name: "Back to the Conversation" }),
    );

    expect(title(panel)).toHaveTextContent("Assistant");
    expect(
      within(panel).getByRole("textbox", { name: "Message" }),
    ).toBeInTheDocument();
  });

  it("opens a Conversation from the list in the Conversation view, and carries it on", async () => {
    const routes = stubRoutes();
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    await user.click(
      await within(panel).findByRole("button", { name: /Booking a holiday/ }),
    );

    expect(title(panel)).toHaveTextContent("Booking a holiday");
    expect(
      await within(panel).findByText("How do I book a holiday?"),
    ).toBeInTheDocument();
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
      timeZone: expect.any(String),
    });
    routes.send({ type: "conversation", id: "c2", title: "Booking a holiday" });
    routes.send({ type: "text", text: "Choose Cancel." });
    routes.end();
    expect(
      await within(panel).findByText("Choose Cancel."),
    ).toBeInTheDocument();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(4);
  });

  it("says a Conversation that's reached its cap is full as soon as it opens", async () => {
    stubRoutes({ details: [{ ...holiday, full: true }] });
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );

    await user.click(
      await within(panel).findByRole("button", { name: /Booking a holiday/ }),
    );

    expect(
      await within(panel).findByText("This Conversation is full."),
    ).toBeInTheDocument();
    const message = within(panel).getByRole("textbox", { name: "Message" });
    await user.type(message, "And cancel one?{Enter}");
    expect(message).toHaveValue("And cancel one?");

    await user.click(
      within(panel).getByRole("button", { name: "Start a new Conversation" }),
    );

    expect(
      within(panel).queryByText("This Conversation is full."),
    ).not.toBeInTheDocument();
    await user.type(message, "{Enter}");
    expect(message).toHaveValue("");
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
    expect(panel).toHaveTextContent("Ask the Assistant anything.");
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
      expect(
        within(panel).queryByRole("button", { name: "Stop" }),
      ).not.toBeInTheDocument(),
    );
    expect(title(panel)).toHaveTextContent("Assistant");
    expect(panel).not.toHaveTextContent("Late words.");
    await user.keyboard("{Enter}");
    expect(routes.posted(1)).not.toHaveProperty("conversationId");
  });

  it("starts a New Conversation from the list, back in the Conversation view", async () => {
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
      await within(panel).findByText("Ask the Assistant anything."),
    ).toBeInTheDocument();
    await vi.waitFor(() => expect(title(panel)).toHaveTextContent("Assistant"));
  });
});

describe("deleting a Conversation", () => {
  async function showList(options?: Parameters<typeof stubRoutes>[0]) {
    const routes = stubRoutes(options);
    const { user, panel } = await openPanel();
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );
    await within(panel).findAllByRole("listitem");
    return { routes, user, panel };
  }

  const row = (panel: HTMLElement, title: string) =>
    within(panel)
      .getAllByRole("listitem")
      .find((item) => item.textContent?.startsWith(title))!;

  const trash = (panel: HTMLElement, title: string) =>
    within(row(panel, title)).getByRole("button", {
      name: "Delete Conversation",
    });

  const confirmDelete = () =>
    within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" });

  async function toList(
    user: ReturnType<typeof userEvent.setup>,
    panel: HTMLElement,
  ) {
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );
    await within(panel).findAllByRole("listitem");
  }

  it("deletes a Conversation from the list once confirmed", async () => {
    const { routes, user, panel } = await showList();

    expect(trash(panel, "Adding a Worker")).toHaveAccessibleDescription(
      "Adding a Worker",
    );
    await user.click(trash(panel, "Adding a Worker"));
    expect(routes.deletes()).toEqual([]);
    expect(
      screen.getByRole("dialog", { name: "Delete “Adding a Worker”?" }),
    ).toHaveTextContent("You can’t undo this.");

    await user.click(confirmDelete());

    expect(routes.deletes()).toEqual(["/assistant/conversations/c1"]);
    await vi.waitFor(() =>
      expect(
        within(panel)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["Booking a holiday5 minutes ago"]),
    );

    await user.click(
      within(panel).getByRole("button", { name: "Back to the Conversation" }),
    );
    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );
    expect(
      within(panel)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Booking a holiday5 minutes ago"]);
  });

  it("keeps the Conversation when the confirm step is cancelled", async () => {
    const { routes, user, panel } = await showList();

    await user.click(trash(panel, "Adding a Worker"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(routes.deletes()).toEqual([]);
    expect(trash(panel, "Adding a Worker")).toBeInTheDocument();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(2);
  });

  it("clears the panel to an empty new Conversation when the one on screen is deleted", async () => {
    const { routes, user, panel } = await showList();
    await user.click(
      within(panel).getByRole("button", { name: /Booking a holiday/ }),
    );
    await within(panel).findByText("How do I book a holiday?");
    await toList(user, panel);

    await user.click(trash(panel, "Booking a holiday"));
    await user.click(confirmDelete());
    await vi.waitFor(() =>
      expect(within(panel).getAllByRole("listitem")).toHaveLength(1),
    );
    await user.click(
      within(panel).getByRole("button", { name: "Back to the Conversation" }),
    );

    expect(title(panel)).toHaveTextContent("Assistant");
    expect(panel).toHaveTextContent("Ask the Assistant anything.");
    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Something new{Enter}",
    );
    expect(routes.posted()).not.toHaveProperty("conversationId");
  });

  it("keeps the Conversation on screen when another is deleted", async () => {
    const { user, panel } = await showList();
    await user.click(
      within(panel).getByRole("button", { name: /Booking a holiday/ }),
    );
    await within(panel).findByText("How do I book a holiday?");
    await toList(user, panel);

    await user.click(trash(panel, "Adding a Worker"));
    await user.click(confirmDelete());
    await vi.waitFor(() =>
      expect(within(panel).getAllByRole("listitem")).toHaveLength(1),
    );
    await user.click(
      within(panel).getByRole("button", { name: "Back to the Conversation" }),
    );

    expect(title(panel)).toHaveTextContent("Booking a holiday");
    expect(panel).toHaveTextContent("How do I book a holiday?");
  });

  it("disables the trash icon on the Conversation whose reply is in flight", async () => {
    const { panel } = await showList({
      conversations: { ...list, replyingId: "c1" },
    });

    expect(trash(panel, "Adding a Worker")).toBeDisabled();
    expect(trash(panel, "Booking a holiday")).toBeEnabled();
  });

  it("disables the trash icon on the Conversation this panel is replying to", async () => {
    const routes = stubRoutes();
    const { user, panel } = await openPanel();
    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "How do I book a holiday?{Enter}",
    );
    routes.send({ type: "conversation", id: "c2", title: "Booking a holiday" });
    await vi.waitFor(() =>
      expect(title(panel)).toHaveTextContent("Booking a holiday"),
    );

    await toList(user, panel);

    expect(trash(panel, "Booking a holiday")).toBeDisabled();
    expect(trash(panel, "Adding a Worker")).toBeEnabled();
  });

  it("hides the trash icon during an Impersonation", async () => {
    const { panel } = await showList({
      conversations: { ...list, deletable: false },
    });

    expect(
      within(panel).queryByRole("button", { name: "Delete Conversation" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the Conversation, and says so, when it can't be deleted", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { user, panel } = await showList({ deleted: 409 });

    await user.click(trash(panel, "Adding a Worker"));
    await user.click(confirmDelete());

    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn’t delete the Conversation. Try again.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(trash(panel, "Adding a Worker")).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(
      "The Assistant's Conversation wasn't deleted:",
      new Error("409"),
    );
  });

  it("lands quietly on the empty state when sending to a Conversation deleted in another tab", async () => {
    const { routes, user, panel } = await showList({
      replies: { error: "not-found", status: 404 },
    });
    await user.click(
      within(panel).getByRole("button", { name: /Booking a holiday/ }),
    );
    await within(panel).findByText("How do I book a holiday?");

    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "And cancel one?{Enter}",
    );

    await vi.waitFor(() => expect(title(panel)).toHaveTextContent("Assistant"));
    expect(panel).toHaveTextContent("Ask the Assistant anything.");
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(panel).getByRole("textbox", { name: "Message" })).toHaveValue(
      "And cancel one?",
    );
    expect(routes.posted()).toHaveProperty("conversationId", "c2");
  });
});
