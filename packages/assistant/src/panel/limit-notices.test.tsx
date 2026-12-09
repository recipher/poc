import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationList, DailyLimit, RefusalError } from "../index.ts";
import { encodeReplyEvent } from "../sse.ts";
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

const resetsAt = "2026-12-21T00:00:00.000Z";

/**
 * The Assistant's routes behind `fetch`: `GET /assistant/conversations`
 * answers no Conversations and `limit` (which the test may change) as its
 * Daily limit, and each reply either
 * refuses with `refuse` or streams a short reply.
 */
function stubRoutes(percentUsed = 0) {
  const routes = {
    limit: { percentUsed, resetsAt } as DailyLimit,
    refuse: undefined as { error: RefusalError; status: number } | undefined,
  };
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    if (url === "/assistant/conversations") {
      return Response.json({
        conversations: [],
        dailyLimit: routes.limit,
        deletable: true,
      } satisfies ConversationList);
    }
    if (routes.refuse) {
      const { error, status } = routes.refuse;
      return Response.json({ error }, { status });
    }
    const events = [
      encodeReplyEvent({ type: "conversation", id: "c1", title: "Hi" }),
      encodeReplyEvent({ type: "text", text: "Hello." }),
      encodeReplyEvent({ type: "end", reason: "complete" }),
    ].join("");
    expect(init?.method).toBe("POST");
    return new Response(events, {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
  vi.stubGlobal("fetch", fetch);
  return routes;
}

let timeZone: string | undefined;

beforeEach(() => {
  window.history.replaceState(null, "", "/worker/jobs/42");
  document.title = "Job 42";
  timeZone = process.env.TZ;
  // Half an hour off UTC, so the reset time is plainly local.
  process.env.TZ = "Asia/Kolkata";
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env.TZ = timeZone;
});

async function openPanel() {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  return {
    user,
    panel,
    message: within(panel).getByRole("textbox", { name: "Message" }),
  };
}

const nearLimit = "You’ve used 80% of today’s limit.";
const atLimit =
  "You’ve reached today’s limit for the Assistant. It resets at 05:30.";

describe("the panel's limit notices", () => {
  it("shows none below 80% of the Daily limit", async () => {
    stubRoutes(79);
    const { panel } = await openPanel();

    await vi.waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        "/assistant/conversations",
        expect.anything(),
      ),
    );
    expect(within(panel).queryByText(nearLimit)).not.toBeInTheDocument();
  });

  it("says so from 80% of the Daily limit, without showing money", async () => {
    stubRoutes(80);
    const { panel, message } = await openPanel();

    expect(await within(panel).findByText(nearLimit)).toBeInTheDocument();
    expect(message).toBeEnabled();
    expect(panel).not.toHaveTextContent("$");
  });

  it("shows the real percentage used past 80%", async () => {
    stubRoutes(93);
    const { panel } = await openPanel();

    expect(
      await within(panel).findByText("You’ve used 93% of today’s limit."),
    ).toBeInTheDocument();
  });

  it("disables the composer at the Daily limit, with its reset in local time", async () => {
    stubRoutes(100);
    const { panel, message } = await openPanel();

    expect(await within(panel).findByText(atLimit)).toBeInTheDocument();
    expect(message).toBeDisabled();
    expect(within(panel).getByRole("button", { name: "Send" })).toBeDisabled();
    expect(within(panel).queryByText(nearLimit)).not.toBeInTheDocument();
    expect(panel).not.toHaveTextContent("$");
  });

  it("notices the Daily limit used up by the reply just sent", async () => {
    const routes = stubRoutes(50);
    const { user, panel, message } = await openPanel();
    routes.limit = { percentUsed: 85, resetsAt };

    await user.type(message, "Hi{Enter}");

    // The reply shows as plain text until the Markdown renderer loads, so
    // the element found first may be swapped for another straight after.
    await vi.waitFor(() =>
      expect(within(panel).getByText("Hello.")).toBeInTheDocument(),
    );
    expect(
      await within(panel).findByText("You’ve used 85% of today’s limit."),
    ).toBeInTheDocument();
  });

  it("disables the composer when a send is refused at the Daily limit, keeping the Conversation readable and the message unsent", async () => {
    const routes = stubRoutes(95);
    const { user, panel, message } = await openPanel();
    await user.type(message, "Hi{Enter}");
    // The reply shows as plain text until the Markdown renderer loads, so
    // the element found first may be swapped for another straight after.
    await vi.waitFor(() =>
      expect(within(panel).getByText("Hello.")).toBeInTheDocument(),
    );
    routes.refuse = { error: "daily-limit", status: 429 };
    routes.limit = { percentUsed: 100, resetsAt };

    await user.type(message, "And again{Enter}");

    expect(await within(panel).findByText(atLimit)).toBeInTheDocument();
    expect(message).toBeDisabled();
    expect(message).toHaveValue("And again");
    expect(within(panel).getByText("Hello.")).toBeInTheDocument();
    expect(
      within(panel).queryByText("And again", { ignore: "textarea" }),
    ).not.toBeInTheDocument();
  });

  it("says a full Conversation is full, keeping the message to send to a new one", async () => {
    const routes = stubRoutes();
    const { user, panel, message } = await openPanel();
    await user.type(message, "Hi{Enter}");
    // The reply shows as plain text until the Markdown renderer loads, so
    // the element found first may be swapped for another straight after.
    await vi.waitFor(() =>
      expect(within(panel).getByText("Hello.")).toBeInTheDocument(),
    );
    routes.refuse = { error: "conversation-full", status: 409 };

    await user.type(message, "And again{Enter}");

    expect(
      await within(panel).findByText("This Conversation is full."),
    ).toBeInTheDocument();
    expect(
      within(panel).queryByText("And again", { ignore: "textarea" }),
    ).not.toBeInTheDocument();
    expect(message).toHaveValue("And again");
    expect(within(panel).getByRole("button", { name: "Send" })).toBeDisabled();

    await user.click(
      within(panel).getByRole("button", { name: "Start a new Conversation" }),
    );

    expect(panel).toHaveTextContent(
      "Ask the Assistant anything. It knows which App you’re in.",
    );
    expect(
      within(panel).queryByText("This Conversation is full."),
    ).not.toBeInTheDocument();
    routes.refuse = undefined;
    await user.type(message, "{Enter}");
    const posts = vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === "POST");
    const sent = JSON.parse(String(posts.at(-1)?.[1]?.body)) as unknown;
    expect(sent).toMatchObject({ text: "And again" });
    expect(sent).not.toHaveProperty("conversationId");
  });
});
