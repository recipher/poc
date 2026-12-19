import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationDetail, ConversationList } from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

/** The Shell's own navigation, which a reply's stream may ask to open a page. */
const onOpenPage = vi.fn<(address: string) => void>();

/** The Shell header's button and the panel, as the Shell's layout places them. */
function Shell({ userSub }: { userSub: string }) {
  const { button, panel } = useAssistantPanel("worker", {
    userSub,
    onOpenPage,
  });
  return (
    <>
      <AssistantButton assistant={button} />
      {panel}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          button.onSignOut?.();
        }}
      >
        <button type="submit">Sign out</button>
      </form>
    </>
  );
}

const asked = {
  id: "m1",
  role: "user",
  text: "How do I book a holiday?",
  created: "2026-12-09T10:00:00.000Z",
  app: "account",
  location: "/accounts",
  pageTitle: "Accounts",
} as const;

const answered = {
  id: "m2",
  role: "assistant",
  text: "Open Holidays and choose Book.",
  created: "2026-12-09T10:00:05.000Z",
  endReason: "complete",
} as const;

const holiday: ConversationDetail = {
  id: "c2",
  title: "Booking a holiday",
  messages: [asked, answered],
  links: [],
  replying: false,
  full: false,
};

const list: ConversationList = {
  conversations: [],
  deletable: true,
  dailyLimit: { percentUsed: 0, resetsAt: "2026-12-10T00:00:00.000Z" },
};

/**
 * The Assistant's routes stubbed behind `fetch`: the list, each
 * Conversation by id (404 for any other), which `details` may change
 * between fetches, stop, and the reply route, whose stream the test feeds.
 */
function stubRoutes(initial: ConversationDetail[] = [holiday]) {
  const encoder = new TextEncoder();
  let details = initial;
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const path = String(input);
    if (path === "/assistant/conversations") return Response.json(list);
    if (path === "/assistant/replies/stop") {
      return new Response(null, { status: 204 });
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
    setDetails(changed: ConversationDetail[]) {
      details = changed;
    },
    send(event: ReplyEvent) {
      controller.enqueue(encoder.encode(encodeReplyEvent(event)));
    },
    end() {
      controller.enqueue(
        encoder.encode(encodeReplyEvent({ type: "end", reason: "complete" })),
      );
      controller.close();
    },
    /** How many times Conversation `id` was fetched. */
    fetched(id: string) {
      return fetch.mock.calls.filter(
        ([input]) => String(input) === `/assistant/conversations/${id}`,
      ).length;
    },
    stopped() {
      return fetch.mock.calls.some(
        ([input]) => String(input) === "/assistant/replies/stop",
      );
    },
  };
}

beforeEach(() => {
  window.history.replaceState(null, "", "/worker/jobs/42");
  document.title = "Job 42";
  sessionStorage.clear();
  onOpenPage.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const assistantButton = () => screen.getByRole("button", { name: "Assistant" });
const panel = () => screen.getByRole("region", { name: "Assistant" });
const queryPanel = () =>
  screen.queryByRole("region", { name: "Assistant", hidden: true });
const message = () => within(panel()).getByRole("textbox", { name: "Message" });

/** A full page load: the page goes, and comes back as `userSub`. */
function reload(userSub = "auth0|alice") {
  cleanup();
  render(<Shell userSub={userSub} />);
}

/** Alice opens the panel and asks, starting Conversation `c2`. */
async function ask(routes: ReturnType<typeof stubRoutes>) {
  const user = userEvent.setup();
  render(<Shell userSub="auth0|alice" />);
  await user.click(assistantButton());
  await user.type(message(), "How do I book a holiday?{Enter}");
  routes.send({ type: "conversation", id: "c2", title: "Booking a holiday" });
  await within(panel()).findByRole("heading", { name: "Booking a holiday" });
  return user;
}

describe("keeping the Assistant's panel across a full page load", () => {
  it("restores the panel open, on its Conversation, with the unsent draft", async () => {
    const routes = stubRoutes();
    const user = await ask(routes);
    routes.send({ type: "text", text: "Open Holidays and choose Book." });
    routes.end();
    await within(panel()).findByText("Open Holidays and choose Book.");
    await user.type(message(), "And cancel one?");

    reload();

    expect(await screen.findByRole("region", { name: "Assistant" }));
    expect(assistantButton()).toHaveAttribute("aria-pressed", "true");
    expect(
      await within(panel()).findByText("Open Holidays and choose Book."),
    ).toBeInTheDocument();
    expect(within(panel()).getByRole("heading")).toHaveTextContent(
      "Booking a holiday",
    );
    expect(message()).toHaveValue("And cancel one?");
  });

  it("restores the panel minimised to its pill", async () => {
    stubRoutes();
    const user = userEvent.setup();
    render(<Shell userSub="auth0|alice" />);
    await user.click(assistantButton());
    await user.type(message(), "Half a thought");
    await user.click(within(panel()).getByRole("button", { name: "Minimise" }));

    reload();

    await user.click(
      await screen.findByRole("button", {
        name: "Show the Assistant: Assistant",
      }),
    );
    expect(message()).toHaveValue("Half a thought");
  });

  it("restores a minimised panel open below Tailwind's `sm`, where there's no pill", async () => {
    stubRoutes();
    const user = userEvent.setup();
    render(<Shell userSub="auth0|alice" />);
    await user.click(assistantButton());
    await user.type(message(), "Half a thought");
    await user.click(within(panel()).getByRole("button", { name: "Minimise" }));
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 40rem)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

    reload();

    expect(
      await screen.findByRole("region", { name: "Assistant" }),
    ).toBeVisible();
    expect(assistantButton()).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.queryByRole("button", { name: /^Show the Assistant/ }),
    ).not.toBeInTheDocument();
    expect(message()).toHaveValue("Half a thought");
  });

  it("restores the panel closed, keeping the draft for when it opens", async () => {
    stubRoutes();
    const user = userEvent.setup();
    render(<Shell userSub="auth0|alice" />);
    await user.click(assistantButton());
    await user.type(message(), "Half a thought");
    await user.click(within(panel()).getByRole("button", { name: "Close" }));

    reload();

    expect(queryPanel()).not.toBeInTheDocument();
    await user.click(assistantButton());
    expect(message()).toHaveValue("Half a thought");
  });

  it("clears the draft once it's sent", async () => {
    stubRoutes();
    const user = userEvent.setup();
    render(<Shell userSub="auth0|alice" />);
    await user.click(assistantButton());
    await user.type(message(), "Sent{Enter}");

    reload();

    expect(await screen.findByRole("region", { name: "Assistant" }));
    expect(message()).toHaveValue("");
  });

  it("starts closed in a new tab", () => {
    stubRoutes();
    render(<Shell userSub="auth0|alice" />);

    expect(queryPanel()).not.toBeInTheDocument();
    expect(assistantButton()).toHaveAttribute("aria-pressed", "false");
  });

  it("shows another User signing in, in the same tab, none of the previous User's state", async () => {
    stubRoutes();
    const user = userEvent.setup();
    render(<Shell userSub="auth0|alice" />);
    await user.click(assistantButton());
    await user.type(message(), "Alice's draft");

    reload("auth0|bob");

    expect(queryPanel()).not.toBeInTheDocument();
    await user.click(assistantButton());
    expect(message()).toHaveValue("");
  });

  it("forgets every User's state at sign-out", async () => {
    stubRoutes();
    const user = userEvent.setup();
    render(<Shell userSub="auth0|alice" />);
    await user.click(assistantButton());
    await user.type(message(), "Alice's draft");

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    reload();

    expect(queryPanel()).not.toBeInTheDocument();
    await user.click(assistantButton());
    expect(message()).toHaveValue("");
  });

  it("drops a Conversation that's gone, quietly, for the empty state", async () => {
    const routes = stubRoutes();
    await ask(routes);
    routes.end();
    routes.setDetails([]);

    reload();

    expect(
      await within(
        await screen.findByRole("region", { name: "Assistant" }),
      ).findByText("Ask the Assistant anything."),
    ).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(within(panel()).getByRole("heading")).toHaveTextContent(
        "Assistant",
      ),
    );
    reload();
    expect(
      await within(
        await screen.findByRole("region", { name: "Assistant" }),
      ).findByText("Ask the Assistant anything."),
    ).toBeInTheDocument();
    expect(routes.fetched("c2")).toBe(1);
  });
});

describe("reopening a Conversation mid-reply", () => {
  const midReply: ConversationDetail = {
    ...holiday,
    messages: [asked],
    replying: true,
  };

  /**
   * Alice asks in `c2`, and the page loads again (after minimising, given
   * `minimised`) before the reply lands. Intervals are fake from the
   * reload, so the test moves the polling on.
   */
  async function reloadMidReply({ minimised = false } = {}) {
    const routes = stubRoutes();
    const user = await ask(routes);
    if (minimised) {
      await user.click(
        within(panel()).getByRole("button", { name: "Minimise" }),
      );
    }
    routes.setDetails([midReply]);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    reload();
    return { routes, user };
  }

  it("shows Replying…, polls every 2 s, and shows the whole reply when it lands", async () => {
    const { routes } = await reloadMidReply();

    expect(
      await within(
        await screen.findByRole("region", { name: "Assistant" }),
      ).findByText("Replying…"),
    ).toBeInTheDocument();
    expect(
      within(panel()).getByText("How do I book a holiday?"),
    ).toBeInTheDocument();
    expect(within(panel()).getByRole("button", { name: "Stop" })).toBeEnabled();
    const fetched = routes.fetched("c2");

    await vi.advanceTimersByTimeAsync(2000);
    expect(routes.fetched("c2")).toBe(fetched + 1);
    expect(within(panel()).getByText("Replying…")).toBeInTheDocument();

    routes.setDetails([holiday]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(
      await within(panel()).findByText("Open Holidays and choose Book."),
    ).toBeInTheDocument();
    expect(within(panel()).queryByText("Replying…")).not.toBeInTheDocument();
    expect(
      within(panel()).queryByRole("button", { name: "Stop" }),
    ).not.toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(4000);
    expect(routes.fetched("c2")).toBe(fetched + 2);
  });

  it("stays put, with no “Opened”, though the reply opened a page in the tab that asked", async () => {
    const { routes } = await reloadMidReply();
    await within(
      await screen.findByRole("region", { name: "Assistant" }),
    ).findByText("Replying…");

    await vi.advanceTimersByTimeAsync(2000);
    routes.setDetails([holiday]);
    await vi.advanceTimersByTimeAsync(2000);

    expect(
      await within(panel()).findByText("Open Holidays and choose Book."),
    ).toBeInTheDocument();
    expect(onOpenPage).not.toHaveBeenCalled();
    expect(within(panel()).queryByText("Opened")).not.toBeInTheDocument();
  });

  it("stops the reply", async () => {
    const { routes, user } = await reloadMidReply();
    const stop = await within(
      await screen.findByRole("region", { name: "Assistant" }),
    ).findByRole("button", { name: "Stop" });

    await user.click(stop);
    expect(routes.stopped()).toBe(true);
    routes.setDetails([
      {
        ...holiday,
        messages: [asked, { ...answered, text: "Open", endReason: "stopped" }],
      },
    ]);
    await vi.advanceTimersByTimeAsync(2000);

    expect(await within(panel()).findByText("Stopped")).toBeInTheDocument();
  });

  it("shows Replying… on the pill and the button's dot, minimised", async () => {
    await reloadMidReply({ minimised: true });

    expect(
      await screen.findByRole("button", {
        name: "Show the Assistant: Replying…",
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("assistant-replying")).toBeInTheDocument();
  });
});
