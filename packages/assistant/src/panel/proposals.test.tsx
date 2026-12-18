import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  assistantPaths,
  type ConversationDetail,
  type Proposal,
} from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

// A Proposal's card, under the reply that made it, and what the pill and
// the live region say of it.

function Shell() {
  const { button, panel } = useAssistantPanel("time");
  return (
    <>
      <AssistantButton assistant={button} />
      {panel}
    </>
  );
}

const proposal: Proposal = {
  id: "p1",
  app: "time",
  action: "Request Leave",
  summary: "Annual leave, Tue 22 to Wed 23 Dec, 2 days",
  state: "to confirm",
};

/**
 * The Assistant's routes behind `fetch`: a reply's stream is fed with
 * `send`, Cancel answers the Proposal as `cancelled` holds it, and a
 * Conversation opens as `detail`.
 */
function stubRoutes(detail?: ConversationDetail) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancels: unknown[] = [];
  const routes = {
    cancels,
    /** What Cancel answers. */
    cancelled: { ...proposal, state: "cancelled" } as Proposal,
    /** Feeds the reply's stream, and waits for the panel to take it in. */
    async send(...events: ReplyEvent[]) {
      await act(async () => {
        for (const event of events) {
          controller.enqueue(encoder.encode(encodeReplyEvent(event)));
        }
        if (events.at(-1)?.type === "end") controller.close();
        await new Promise((resolve) => setTimeout(resolve));
      });
    },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (String(url) === assistantPaths.cancelProposal) {
        cancels.push(JSON.parse(String(init?.body)));
        return Response.json({ proposal: routes.cancelled });
      }
      if (init?.method === "POST") {
        return new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              controller = c;
            },
          }),
          { headers: { "Content-Type": "text/event-stream" } },
        );
      }
      if (detail && String(url).endsWith(`/${detail.id}`)) {
        return Response.json(detail);
      }
      return Response.json({
        conversations: detail
          ? [{ id: detail.id, title: detail.title, updated: "" }]
          : [],
        dailyLimit: { percentUsed: 0, resetsAt: "" },
        deletable: true,
      });
    }),
  );
  return routes;
}

beforeEach(() => {
  window.history.replaceState(null, "", "/time");
  document.title = "My time off";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The panel, open, with a request sent and its reply on the way. */
async function ask(routes = stubRoutes()) {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  const message = within(panel).getByRole("textbox", { name: "Message" });
  await user.type(message, "Two days off next week, please{Enter}");
  await routes.send({ type: "conversation", id: "c1", title: "Two days" });
  return { user, panel, message, ...routes };
}

/** The panel with a Proposal made and its reply ended. */
async function proposed() {
  const asked = await ask();
  await asked.send(
    { type: "lookup", apps: ["time"] },
    { type: "proposal", proposal },
    { type: "text", text: "A card is waiting for you to confirm." },
    { type: "end", reason: "complete", apps: ["time"] },
  );
  return asked;
}

const card = (panel: HTMLElement) =>
  within(panel).getByRole("group", { name: "Request Leave · Time" });

/** A Conversation as it loads, whose one reply made `made`. */
const loaded = (made: Proposal): ConversationDetail => ({
  id: "c1",
  title: "Two days",
  links: [],
  replying: false,
  full: false,
  messages: [
    {
      id: "m1",
      role: "user",
      text: "Two days off next week, please",
      created: "2026-12-18T10:00:00.000Z",
      app: "time",
      location: "/",
      pageTitle: "My time off",
    },
    {
      id: "m2",
      role: "assistant",
      text: "A card is waiting for you to confirm.",
      created: "2026-12-18T10:00:05.000Z",
      endReason: "complete",
      apps: ["time"],
      proposal: made,
    },
  ],
});

/** The panel, open on the Conversation `detail`. */
async function opened(detail: ConversationDetail) {
  stubRoutes(detail);
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  await user.click(
    within(panel).getByRole("button", { name: "Conversations" }),
  );
  await user.click(await within(panel).findByText(detail.title));
  await within(panel).findByText("A card is waiting for you to confirm.");
  return { user, panel };
}

describe("a Proposal's card", () => {
  it("appears under the reply as a labelled group, with the action and its App, a badge, the App's summary, Confirm and Cancel, and nothing to edit", async () => {
    const { panel } = await proposed();

    const group = card(panel);
    expect(within(group).getByText("To confirm")).toBeInTheDocument();
    expect(
      within(group).getByText("Annual leave, Tue 22 to Wed 23 Dec, 2 days"),
    ).toBeInTheDocument();
    expect(
      within(group).getByText(
        "Nothing is requested until you confirm. To change it, tell the Assistant.",
      ),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole("button", { name: "Confirm" }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
    expect(within(group).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("has Confirm disabled until the reply has ended", async () => {
    const { panel, send } = await ask();

    await send({ type: "proposal", proposal });
    expect(
      within(card(panel)).getByRole("button", { name: "Confirm" }),
    ).toBeDisabled();

    await send({ type: "text", text: "A card is waiting." });
    expect(
      within(card(panel)).getByRole("button", { name: "Confirm" }),
    ).toBeDisabled();

    await send({ type: "end", reason: "complete", apps: ["time"] });
    expect(
      within(card(panel)).getByRole("button", { name: "Confirm" }),
    ).toBeEnabled();
  });

  it("is out of date, never confirmed, when its reply ends any other way", async () => {
    const { panel, send } = await ask();

    await send(
      { type: "proposal", proposal },
      { type: "end", reason: "stopped" },
    );

    const group = card(panel);
    expect(within(group).getByText("Out of date")).toBeInTheDocument();
    expect(
      within(group).getByText("Never confirmed. Nothing was requested."),
    ).toBeInTheDocument();
    expect(
      within(group).queryByRole("button", { name: "Confirm" }),
    ).not.toBeInTheDocument();
  });

  it("is cancelled by Cancel, which strikes the summary through and takes the buttons away", async () => {
    const { user, panel, cancels } = await proposed();

    await user.click(
      within(card(panel)).getByRole("button", { name: "Cancel" }),
    );

    const group = card(panel);
    expect(await within(group).findByText("Cancelled")).toBeInTheDocument();
    expect(cancels).toEqual([{ conversationId: "c1", proposalId: "p1" }]);
    expect(
      within(group).getByText("Annual leave, Tue 22 to Wed 23 Dec, 2 days")
        .tagName,
    ).toBe("S");
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    expect(
      within(group).getByText("Nothing was requested."),
    ).toBeInTheDocument();
  });

  it("leaves the composer free while it waits, and goes out of date when another message is sent", async () => {
    const { user, panel, message, send } = await proposed();
    expect(message).toBeEnabled();

    await user.type(message, "Make it three days{Enter}");
    await send({ type: "conversation", id: "c1", title: "Two days" });

    const group = card(panel);
    expect(within(group).getByText("Out of date")).toBeInTheDocument();
    expect(
      within(group).getByText(
        "Replaced by a later message. Nothing was requested.",
      ),
    ).toBeInTheDocument();
    expect(
      within(group).getByText("Annual leave, Tue 22 to Wed 23 Dec, 2 days")
        .tagName,
    ).toBe("S");
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    await send({ type: "end", reason: "complete" });
  });

  it("waits on when another message is refused", async () => {
    const { user, panel, message } = await proposed();
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ error: "daily-limit" }, { status: 429 }),
    );

    await user.type(message, "Make it three days{Enter}");

    await waitFor(() => expect(message).toHaveValue("Make it three days"));
    expect(
      within(card(panel)).getByRole("button", { name: "Confirm" }),
    ).toBeEnabled();
  });

  it("stays in the Conversation: an old one never answered reads never confirmed", async () => {
    const { panel } = await opened(
      loaded({ ...proposal, state: "out of date", why: "never confirmed" }),
    );

    const group = card(panel);
    expect(within(group).getByText("Out of date")).toBeInTheDocument();
    expect(
      within(group).getByText("Never confirmed. Nothing was requested."),
    ).toBeInTheDocument();
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
  });

  it("still waits in a Conversation opened again in its Session", async () => {
    const { panel } = await opened(loaded(proposal));

    expect(
      within(card(panel)).getByRole("button", { name: "Confirm" }),
    ).toBeEnabled();
  });
});

describe("while a Proposal waits", () => {
  it("the pill asks to confirm it, then goes back to the title once it's cancelled", async () => {
    const { user, panel } = await proposed();

    await user.click(within(panel).getByRole("button", { name: "Minimise" }));
    expect(
      screen.getByRole("button", {
        name: "Show the Assistant: Confirm: Request Leave?",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Show the Assistant/ }),
    );
    await user.click(
      within(card(panel)).getByRole("button", { name: "Cancel" }),
    );
    await within(card(panel)).findByText("Cancelled");
    await user.click(within(panel).getByRole("button", { name: "Minimise" }));
    expect(
      screen.getByRole("button", { name: "Show the Assistant: Two days" }),
    ).toBeInTheDocument();
  });

  it("the live region announces it, politely, and that nothing happens until it's confirmed", async () => {
    await proposed();

    const live = document.querySelector('[aria-live="polite"]');
    await waitFor(() =>
      expect(live).toHaveTextContent(
        "The Assistant asks you to confirm: Request Leave · Time. Annual leave, Tue 22 to Wed 23 Dec, 2 days. Nothing happens until you confirm.",
      ),
    );
  });
});
