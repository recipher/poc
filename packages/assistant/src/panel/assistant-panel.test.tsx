import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RefusalError } from "../index.ts";
import { type EndReason, encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

/** The header's button and the panel, as the Shell's layout places them. */
function Shell({ current = "worker" }: { current?: string }) {
  const { button, panel } = useAssistantPanel(current);
  return (
    <>
      <AssistantButton assistant={button} />
      {panel}
    </>
  );
}

/**
 * A reply route stubbed behind `fetch`: each POST gets a stream the test
 * feeds with `send` and ends with `end`, unless `refuseNext` queued a
 * refusal, and Stop's POST gets a 204. The Conversations list's GET,
 * which carries the Daily limit, answers none, with nothing used.
 */
function stubReplies() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const refusals: Response[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    if (init?.method !== "POST") {
      return Response.json({
        conversations: [],
        dailyLimit: { percentUsed: 0, resetsAt: "" },
      });
    }
    if (url === "/assistant/replies/stop") {
      return new Response(null, { status: 204 });
    }
    const refusal = refusals.shift();
    if (refusal) return refusal;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
  vi.stubGlobal("fetch", fetch);
  const replyCalls = () =>
    fetch.mock.calls.filter(([url]) => url === "/assistant/replies");
  return {
    fetch,
    send(event: ReplyEvent) {
      controller.enqueue(encoder.encode(encodeReplyEvent(event)));
    },
    end(reason: EndReason = "complete") {
      controller.enqueue(
        encoder.encode(encodeReplyEvent({ type: "end", reason })),
      );
      controller.close();
    },
    /** The panel's POSTs, oldest first. */
    posts() {
      return fetch.mock.calls.filter(([, init]) => init?.method === "POST");
    },
    /** The next send is refused with `error`. */
    refuseNext(error: RefusalError, status: number) {
      refusals.push(Response.json({ error }, { status }));
    },
    /** What the panel posted to the reply route, parsed. */
    posted(call = 0) {
      return JSON.parse(String(replyCalls()[call][1]?.body));
    },
    /** How many times the panel posted to the reply route. */
    replyCount: () => replyCalls().length,
    /** Whether the panel asked the reply route to stop. */
    stopped: () =>
      fetch.mock.calls.some(
        ([url, init]) =>
          url === "/assistant/replies/stop" && init?.method === "POST",
      ),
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

describe("the Assistant's panel", () => {
  it("opens from the header's button, which shows as pressed, and closes", async () => {
    const { user, panel } = await openPanel();

    expect(screen.getByRole("button", { name: "Assistant" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(within(panel).getByRole("button", { name: "Close" }));

    expect(
      screen.queryByRole("region", { name: "Assistant" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assistant" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("starts empty, saying what the Assistant knows", async () => {
    const { panel } = await openPanel();

    expect(panel).toHaveTextContent(
      "Ask the Assistant anything. It knows which App you’re in.",
    );
  });

  it("shows the App and Location the Assistant knows about", async () => {
    const { panel } = await openPanel();

    expect(
      within(panel).getByTitle("Where the Assistant knows you are"),
    ).toHaveTextContent("Worker · /jobs/42");
  });

  it("sends a message on Enter, with where it was sent from, and streams the reply in", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();

    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "How do I add a Worker?{Enter}",
    );

    expect(replies.fetch).toHaveBeenCalledWith(
      "/assistant/replies",
      expect.objectContaining({ method: "POST" }),
    );
    expect(replies.posted()).toEqual({
      text: "How do I add a Worker?",
      app: "worker",
      location: "/jobs/42",
      pageTitle: "Job 42",
    });
    expect(within(panel).getByRole("textbox", { name: "Message" })).toHaveValue(
      "",
    );
    const sent = within(panel).getByText("How do I add a Worker?");
    expect(sent.closest("li")).toHaveTextContent("Worker · /jobs/42");
    expect(
      await within(panel).findByLabelText("The Assistant is replying"),
    ).toBeInTheDocument();

    replies.send({
      type: "conversation",
      id: "c1",
      title: "How do I add a Worker?",
    });
    replies.send({ type: "text", text: "Open Worker, " });
    expect(await within(panel).findByText(/Open Worker,/)).toBeInTheDocument();
    expect(
      within(panel).queryByLabelText("The Assistant is replying"),
    ).not.toBeInTheDocument();
    expect(within(panel).getByTestId("cursor")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Stop" })).toBeEnabled();

    replies.send({ type: "text", text: "then choose Add.\nThat's it." });
    replies.end();

    expect(
      await within(panel).findByText(/Open Worker, then choose Add\./),
    ).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(within(panel).queryByTestId("cursor")).not.toBeInTheDocument(),
    );
  });

  it("carries on the Conversation with the next message", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();
    const message = within(panel).getByRole("textbox", { name: "Message" });

    await user.type(message, "One{Enter}");
    replies.send({ type: "conversation", id: "c1", title: "One" });
    replies.send({ type: "text", text: "Sure." });
    replies.end();
    await within(panel).findByText("Sure.");
    await vi.waitFor(() =>
      expect(within(panel).queryByTestId("cursor")).not.toBeInTheDocument(),
    );
    await user.type(message, "Two{Enter}");

    expect(replies.posted(1)).toMatchObject({
      conversationId: "c1",
      text: "Two",
    });
  });

  it("adds a new line on Shift+Enter, rather than sending", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();
    const message = within(panel).getByRole("textbox", { name: "Message" });

    await user.type(message, "One{Shift>}{Enter}{/Shift}Two");

    expect(message).toHaveValue("One\nTwo");
    expect(replies.posts()).toEqual([]);
  });

  it("counts characters from 90% of 8,000, and past it turns red and won't send", async () => {
    const { user, panel } = await openPanel();
    const message = within(panel).getByRole("textbox", { name: "Message" });

    await user.click(message);
    await user.paste("a".repeat(7199));
    expect(within(panel).queryByText(/\/8,000/)).not.toBeInTheDocument();

    await user.paste("a");
    expect(within(panel).getByText("7,200/8,000")).not.toHaveClass(
      "text-destructive",
    );
    expect(within(panel).getByRole("button", { name: "Send" })).toBeEnabled();

    await user.paste("a".repeat(801));
    expect(within(panel).getByText("8,001/8,000")).toHaveClass(
      "text-destructive",
    );
    expect(within(panel).getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("stays open, and keeps its Conversation, as the User moves between Apps", async () => {
    const replies = stubReplies();
    const user = userEvent.setup();
    const { rerender } = render(<Shell current="worker" />);
    await user.click(screen.getByRole("button", { name: "Assistant" }));
    await user.type(
      screen.getByRole("textbox", { name: "Message" }),
      "Hi{Enter}",
    );
    replies.send({ type: "conversation", id: "c1", title: "Hi" });
    replies.send({ type: "text", text: "Hello" });

    window.history.replaceState(null, "", "/account/accounts");
    document.title = "Accounts";
    rerender(<Shell current="account" />);
    replies.send({ type: "text", text: " again." });
    replies.end();

    const panel = screen.getByRole("region", { name: "Assistant" });
    expect(await within(panel).findByText("Hello again.")).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(
        within(panel).getByTitle("Where the Assistant knows you are"),
      ).toHaveTextContent("Account · /accounts"),
    );
  });

  it("turns Send into Stop while a reply streams, and keeps a stopped reply's text, labelled Stopped", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();

    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Count to ten{Enter}",
    );
    replies.send({ type: "conversation", id: "c1", title: "Count to ten" });
    replies.send({ type: "text", text: "One, two," });
    await within(panel).findByText(/One, two,/);
    expect(
      within(panel).queryByRole("button", { name: "Send" }),
    ).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Stop" }));

    expect(replies.stopped()).toBe(true);
    replies.end("stopped");
    expect(await within(panel).findByText("Stopped")).toBeInTheDocument();
    expect(within(panel).getByText("One, two,")).toBeInTheDocument();
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "Send" }),
    ).toBeInTheDocument();
  });

  it.each(["failed", "timed out"] as const)(
    "says a %s reply stopped part-way, and tries it again in place",
    async (reason) => {
      const replies = stubReplies();
      const { user, panel } = await openPanel();
      await user.type(
        within(panel).getByRole("textbox", { name: "Message" }),
        "Hello{Enter}",
      );
      replies.send({ type: "conversation", id: "c1", title: "Hello" });
      replies.send({ type: "text", text: "Part of" });
      replies.end(reason);

      const alert = await within(panel).findByRole("alert");
      expect(alert).toHaveTextContent("The reply stopped part-way.");
      await user.click(
        within(alert).getByRole("button", { name: "Try again" }),
      );

      expect(replies.posted(1)).toEqual({
        conversationId: "c1",
        retry: true,
        text: "Hello",
        app: "worker",
        location: "/jobs/42",
        pageTitle: "Job 42",
      });
      replies.send({ type: "conversation", id: "c1", title: "Hello" });
      replies.send({ type: "text", text: "A whole reply." });
      replies.end();
      expect(
        await within(panel).findByText("A whole reply."),
      ).toBeInTheDocument();
      expect(within(panel).queryByText("Part of")).not.toBeInTheDocument();
      expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
      expect(within(panel).getAllByRole("listitem")).toHaveLength(2);
    },
  );

  it("says the Assistant couldn't reply when none of a failed reply arrived", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();

    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Hello{Enter}",
    );
    replies.send({ type: "conversation", id: "c1", title: "Hello" });
    replies.end("failed");

    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent("The Assistant couldn’t reply.");
    expect(
      within(alert).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("says the Assistant is replying in another tab when a send is refused for it, keeping the message to send", async () => {
    const replies = stubReplies();
    replies.refuseNext("replying", 409);
    const { user, panel } = await openPanel();
    const message = within(panel).getByRole("textbox", { name: "Message" });

    await user.type(message, "Hello{Enter}");

    expect(
      await within(panel).findByText(
        "The Assistant is replying in another tab.",
      ),
    ).toBeInTheDocument();
    expect(message).toHaveValue("Hello");
    expect(within(panel).queryByRole("listitem")).not.toBeInTheDocument();

    await user.type(message, "{Enter}");
    expect(replies.replyCount()).toBe(2);
    expect(
      within(panel).queryByText("The Assistant is replying in another tab."),
    ).not.toBeInTheDocument();
  });

  it("minimises to a pill with the Conversation's title, and restores with its draft intact", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();
    const message = within(panel).getByRole("textbox", { name: "Message" });
    await user.type(message, "How do I add a Worker?{Enter}");
    replies.send({
      type: "conversation",
      id: "c1",
      title: "How do I add a Worker?",
    });
    replies.send({ type: "text", text: "Open Worker." });
    replies.end();
    await vi.waitFor(() =>
      expect(within(panel).queryByTestId("cursor")).not.toBeInTheDocument(),
    );
    await user.type(message, "And a Job");

    await user.click(within(panel).getByRole("button", { name: "Minimise" }));

    expect(
      screen.queryByRole("region", { name: "Assistant" }),
    ).not.toBeInTheDocument();
    const pill = screen.getByRole("button", {
      name: "Show the Assistant: How do I add a Worker?",
    });
    expect(screen.getByRole("button", { name: "Assistant" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await user.click(pill);

    const restored = screen.getByRole("region", { name: "Assistant" });
    expect(
      within(restored).getByText("How do I add a Worker?", { selector: "div" }),
    ).toBeInTheDocument();
    expect(
      within(restored).getByRole("textbox", { name: "Message" }),
    ).toHaveValue("And a Job");
    expect(
      screen.queryByRole("button", { name: /Show the Assistant/ }),
    ).not.toBeInTheDocument();
  });

  it("restores from the header's button when minimised", async () => {
    const { user, panel } = await openPanel();

    await user.click(within(panel).getByRole("button", { name: "Minimise" }));
    await user.click(screen.getByRole("button", { name: "Assistant" }));

    expect(
      screen.getByRole("region", { name: "Assistant" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assistant" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("reads “Replying…” on the pill while a reply streams", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();
    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Hi{Enter}",
    );
    replies.send({ type: "conversation", id: "c1", title: "Hi" });

    await user.click(within(panel).getByRole("button", { name: "Minimise" }));

    expect(
      screen.getByRole("button", { name: "Show the Assistant: Replying…" }),
    ).toBeInTheDocument();
    replies.end();
    expect(
      await screen.findByRole("button", { name: "Show the Assistant: Hi" }),
    ).toBeInTheDocument();
  });

  it("puts a dot on the header's button while a reply streams with the panel minimised or closed", async () => {
    const replies = stubReplies();
    const { user, panel } = await openPanel();
    const button = screen.getByRole("button", { name: "Assistant" });
    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Hi{Enter}",
    );
    expect(button).not.toHaveAccessibleDescription();

    await user.click(within(panel).getByRole("button", { name: "Minimise" }));
    expect(button).toHaveAccessibleDescription("The Assistant is replying");

    await user.click(button);
    expect(button).not.toHaveAccessibleDescription();

    await user.click(
      within(screen.getByRole("region", { name: "Assistant" })).getByRole(
        "button",
        { name: "Close" },
      ),
    );
    expect(button).toHaveAccessibleDescription("The Assistant is replying");

    replies.end();
    await vi.waitFor(() => expect(button).not.toHaveAccessibleDescription());
  });

  it("has no Minimise below Tailwind's `sm`, where it fills the screen", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 40rem)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { panel } = await openPanel();

    expect(
      within(panel).queryByRole("button", { name: "Minimise" }),
    ).not.toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "Close" }),
    ).toBeInTheDocument();
  });

  it("names the pill for the Assistant before the Conversation has a title", async () => {
    const { user, panel } = await openPanel();

    await user.click(within(panel).getByRole("button", { name: "Minimise" }));

    expect(
      screen.getByRole("button", { name: "Show the Assistant: Assistant" }),
    ).toBeInTheDocument();
  });
});
