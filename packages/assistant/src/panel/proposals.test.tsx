import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryRouter,
  redirectDocument,
  RouterProvider,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  assistantPaths,
  type ConversationDetail,
  type Proposal,
  type ProposalFields,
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

const proposal = {
  id: "p1",
  app: "time",
  action: "Request Leave",
  summary: "Annual leave, Tue 22 to Wed 23 Dec, 2 days",
  state: "to confirm",
  link: "/time",
} satisfies Proposal;

/** Where a Proposal stands: all of it but what every Proposal carries. */
type Standing = Proposal extends infer Each
  ? Each extends Proposal
    ? Omit<Each, keyof ProposalFields>
    : never
  : never;

/** The Shell's layout, in a router: a card's links are its links. */
function renderShell() {
  const router = createMemoryRouter([{ path: "*", element: <Shell /> }], {
    initialEntries: ["/time"],
  });
  render(<RouterProvider router={router} />);
  return router;
}

/**
 * The Assistant's routes behind `fetch`: a reply's stream is fed with
 * `send`, Cancel answers the Proposal as `cancelled` holds it, Confirm
 * answers what `confirmed` gives, and a Conversation opens as `detail`,
 * which a test may change.
 */
function stubRoutes(detail?: ConversationDetail) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancels: unknown[] = [];
  const confirms: unknown[] = [];
  const routes = {
    detail,
    cancels,
    confirms,
    /** What Confirm answers: the Proposal as it then is, or a response. */
    confirmed: (): Proposal | Response | Promise<Proposal | Response> => ({
      ...proposal,
      state: "done",
      link: "/time/my-time-off",
    }),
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
      if (String(url) === assistantPaths.confirmProposal) {
        confirms.push(JSON.parse(String(init?.body)));
        const confirmed = await routes.confirmed();
        return confirmed instanceof Response
          ? asABrowserGives(confirmed, init)
          : Response.json({ proposal: confirmed });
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
        return Response.json(routes.detail);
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

/**
 * The Shell's answer as a browser's `fetch` gives it to the page. A
 * redirect is followed unless the page asked not to: then it's opaque.
 * Followed, one back to the route itself (the Shell's answer to a
 * signed-out data request) is redirected again without end, which the
 * browser gives up on.
 */
function asABrowserGives(answer: Response, init?: RequestInit): Response {
  if (answer.status < 300 || answer.status > 399) return answer;
  if (init?.redirect !== "manual") throw new TypeError("Failed to fetch");
  return {
    type: "opaqueredirect",
    status: 0,
    ok: false,
    redirected: false,
  } as Response;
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
  const router = renderShell();
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  const message = within(panel).getByRole("textbox", { name: "Message" });
  await user.type(message, "Two days off next week, please{Enter}");
  await routes.send({ type: "conversation", id: "c1", title: "Two days" });
  return { user, panel, message, router, routes, ...routes };
}

/** The panel with a Proposal made and its reply ended. */
async function proposed(made: Proposal = proposal) {
  const asked = await ask();
  await asked.send(
    { type: "lookup", apps: ["time"] },
    { type: "proposal", proposal: made },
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
  const routes = stubRoutes(detail);
  const user = userEvent.setup();
  const router = renderShell();
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  await user.click(
    within(panel).getByRole("button", { name: "Conversations" }),
  );
  await user.click(await within(panel).findByText(detail.title));
  await within(panel).findByText("A card is waiting for you to confirm.");
  return { user, panel, router, routes };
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

  it("says so politely once it's cancelled, and keeps the keyboard's focus on the card when its buttons go", async () => {
    const { user, panel } = await proposed();

    await user.click(
      within(card(panel)).getByRole("button", { name: "Cancel" }),
    );

    await waitFor(() =>
      expect(live()).toHaveTextContent(
        "Request Leave · Time. Cancelled. Nothing was requested.",
      ),
    );
    expect(alert()).toBeEmptyDOMElement();
    expect(card(panel)).toHaveFocus();
  });

  it("leaves focus where it is when it changes with focus elsewhere", async () => {
    const { user, panel, message, send } = await proposed();

    await user.type(message, "Make it three days{Enter}");
    await send({ type: "conversation", id: "c1", title: "Two days" });

    expect(within(card(panel)).getByText("Out of date")).toBeInTheDocument();
    expect(message).toHaveFocus();
    await send({ type: "end", reason: "complete" });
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

const summary = "Annual leave, Tue 22 to Wed 23 Dec, 2 days";
function live() {
  return document.querySelector('[aria-live="polite"]');
}
function alert() {
  return screen.getByRole("alert");
}
const confirmIn = (panel: HTMLElement) =>
  within(card(panel)).getByRole("button", { name: "Confirm" });

describe("Confirm", () => {
  it("sends only the Proposal's ids, and reads asking its App, with no buttons, until the server answers", async () => {
    const { user, panel, routes, confirms } = await proposed();
    let answer!: (confirmed: Proposal) => void;
    routes.confirmed = () => new Promise((resolve) => (answer = resolve));

    await user.click(confirmIn(panel));

    const group = card(panel);
    expect(within(group).getByText("Asking Time…")).toBeInTheDocument();
    expect(within(group).getByText(summary).tagName).toBe("P");
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    expect(confirms).toEqual([{ conversationId: "c1", proposalId: "p1" }]);
    await waitFor(() => expect(live()).toHaveTextContent("Asking Time…"));
    // Its buttons have gone: the keyboard stays on the card.
    expect(group).toHaveFocus();

    await act(async () =>
      answer({ ...proposal, state: "done", link: "/time" }),
    );
    expect(within(card(panel)).getByText("Requested")).toBeInTheDocument();
  });

  it("can't be pressed twice", async () => {
    const { user, panel, routes, confirms } = await proposed();
    routes.confirmed = () => new Promise(() => {});

    await user.dblClick(confirmIn(panel));

    expect(confirms).toHaveLength(1);
  });

  it("reads Requested, with a link that opens it in its App, and says so politely", async () => {
    const { user, panel, router } = await proposed();

    await user.click(confirmIn(panel));

    const group = card(panel);
    expect(await within(group).findByText("Requested")).toBeInTheDocument();
    expect(within(group).getByText(summary).tagName).toBe("P");
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    expect(live()).toHaveTextContent(
      `Request Leave · Time. Requested. ${summary}.`,
    );
    expect(alert()).toBeEmptyDOMElement();

    await user.click(
      within(group).getByRole("link", { name: "See it in Time" }),
    );
    expect(router.state.location.pathname).toBe("/time/my-time-off");
  });

  it("goes back to the title on the pill once it's confirmed", async () => {
    const { user, panel } = await proposed();

    await user.click(confirmIn(panel));
    await within(card(panel)).findByText("Requested");
    await user.click(within(panel).getByRole("button", { name: "Minimise" }));

    expect(
      screen.getByRole("button", { name: "Show the Assistant: Two days" }),
    ).toBeInTheDocument();
  });
});

describe("a Confirm that came to nothing", () => {
  /** The card and the alert once Confirm has answered `confirmed`. */
  async function confirmed(answer: Standing | Response) {
    const asked = await proposed();
    asked.routes.confirmed = () =>
      answer instanceof Response ? answer : { ...proposal, ...answer };
    await asked.user.click(confirmIn(asked.panel));
    const group = card(asked.panel);
    await waitFor(() =>
      expect(within(group).queryByText("Asking Time…")).not.toBeInTheDocument(),
    );
    return { ...asked, group };
  }

  it("reads Not requested with the App's reason, and no Try again, for the App's own refusal, as an alert", async () => {
    const { group } = await confirmed({
      state: "not done",
      why: "refused",
      reason: "That overlaps Leave you already have.",
    });

    expect(within(group).getByText("Not requested")).toBeInTheDocument();
    const reason = "Not requested. That overlaps Leave you already have.";
    expect(within(group).getByText(reason)).toBeInTheDocument();
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    expect(alert()).toHaveTextContent(`Request Leave · Time. ${reason}`);
    expect(live()).toBeEmptyDOMElement();
  });

  it("reads “Not requested: Time can’t do this now” for a Tool that has gone or access lost", async () => {
    const { group } = await confirmed({ state: "not done", why: "cannot" });

    expect(
      within(group).getByText("Not requested: Time can’t do this now."),
    ).toBeInTheDocument();
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    expect(alert()).toHaveTextContent("Not requested: Time can’t do this now.");
  });

  it("reads Not requested with Try again where the App wasn't available, and Try again confirms the same Proposal", async () => {
    const { user, panel, group, routes, confirms } = await confirmed({
      state: "not done",
      why: "unavailable",
      link: "/time",
      retriable: true,
    });
    expect(
      within(group).getByText("Not requested: Time isn’t available just now."),
    ).toBeInTheDocument();

    routes.confirmed = () => ({ ...proposal, state: "done", link: "/time" });
    await user.click(within(group).getByRole("button", { name: "Try again" }));

    expect(
      await within(card(panel)).findByText("Requested"),
    ).toBeInTheDocument();
    expect(confirms).toEqual([
      { conversationId: "c1", proposalId: "p1" },
      { conversationId: "c1", proposalId: "p1" },
    ]);
    expect(alert()).toBeEmptyDOMElement();
  });

  it("has no Try again once the Proposal can't be tried again", async () => {
    const { group } = await confirmed({
      state: "not done",
      why: "unavailable",
      link: "/time",
    });

    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    ["the App", () => ({ state: "not done", why: "signed out" }) as const],
    // What the Shell's sign-in answers a signed-out data request.
    ["the Shell", () => redirectDocument(assistantPaths.confirmProposal)],
  ])(
    "reads Not requested with a way to sign in when %s says the User is signed out",
    async (_, answer) => {
      const { group } = await confirmed(answer());

      expect(
        within(group).getByText("Not requested: you’re signed out."),
      ).toBeInTheDocument();
      expect(
        within(group).getByRole("link", { name: "Sign in" }),
      ).toHaveAttribute("href", window.location.href);
      expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    },
  );

  it("reads that it couldn't tell whether it was requested, with Try again and a link to look in the App, as an alert", async () => {
    const { group, router, user } = await confirmed({
      state: "unknown",
      link: "/time",
      retriable: true,
    });

    expect(within(group).getByText("Couldn’t tell")).toBeInTheDocument();
    const says =
      "Couldn’t tell whether it was requested: Time didn’t give a clear answer. Check in Time before you try again.";
    expect(within(group).getByText(says)).toBeInTheDocument();
    expect(within(group).getByText(summary).tagName).toBe("P");
    expect(
      within(group).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(alert()).toHaveTextContent(says);

    await user.click(
      within(group).getByRole("link", { name: "Check in Time" }),
    );
    expect(router.state.location.pathname).toBe("/time");
  });

  it("couldn't tell, either, when the Shell's server gives no answer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { group } = await confirmed(new Response(null, { status: 502 }));

    expect(warn).toHaveBeenCalledWith(
      "The Assistant's Proposal got no answer:",
      expect.any(Error),
    );

    expect(within(group).getByText("Couldn’t tell")).toBeInTheDocument();
    expect(
      within(group).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("looks for it where the server would have, when the Shell's server gives no answer", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const asked = await proposed({ ...proposal, link: "/time/my-time-off" });
    asked.routes.confirmed = () => new Response(null, { status: 502 });
    await asked.user.click(confirmIn(asked.panel));

    await asked.user.click(
      await within(card(asked.panel)).findByRole("link", {
        name: "Check in Time",
      }),
    );
    expect(asked.router.state.location.pathname).toBe("/time/my-time-off");
  });

  it("is out of date, struck through, with what it would now be, where it had changed", async () => {
    const { group } = await confirmed({
      state: "out of date",
      why: "changed",
      changedTo: "Annual leave, Tue 22 Dec, 1 day",
    });

    expect(within(group).getByText("Out of date")).toBeInTheDocument();
    expect(within(group).getByText(summary).tagName).toBe("S");
    const says =
      "It has changed since: it would now be “Annual leave, Tue 22 Dec, 1 day”. Nothing was requested. To request that, tell the Assistant.";
    expect(within(group).getByText(says)).toBeInTheDocument();
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    expect(alert()).toHaveTextContent(says);
  });

  it("waits on, as it was, when the Shell refuses the request", async () => {
    const { panel } = await confirmed(
      Response.json({ error: "not-found" }, { status: 404 }),
    );

    expect(confirmIn(panel)).toBeEnabled();
  });
});

describe("a card confirmed elsewhere", () => {
  it("reads asking in a Conversation opened meanwhile, and is fetched again until the server says what became of it, without an announcement", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { panel, routes } = await opened(
        loaded({ ...proposal, state: "asking" }),
      );
      expect(within(card(panel)).getByText("Asking Time…")).toBeInTheDocument();

      routes.detail = loaded({ ...proposal, state: "done", link: "/time" });
      await act(() => vi.advanceTimersByTimeAsync(2000));

      expect(
        await within(card(panel)).findByText("Requested"),
      ).toBeInTheDocument();
      expect(alert()).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a card asking in a Conversation that has since been deleted", () => {
  it("stops fetching it, and the panel is cleared", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { panel } = await opened(loaded({ ...proposal, state: "asking" }));
      const fetches = () =>
        vi
          .mocked(fetch)
          .mock.calls.filter(([url]) => String(url).endsWith("/c1")).length;
      vi.mocked(fetch).mockImplementation(async (url) =>
        String(url).endsWith("/c1")
          ? Response.json({ error: "not-found" }, { status: 404 })
          : Response.json({
              conversations: [],
              dailyLimit: { percentUsed: 0, resetsAt: "" },
              deletable: true,
            }),
      );

      await act(() => vi.advanceTimersByTimeAsync(2000));
      await waitFor(() =>
        expect(
          within(panel).queryByRole("group", { name: "Request Leave · Time" }),
        ).not.toBeInTheDocument(),
      );
      const asked = fetches();
      await act(() => vi.advanceTimersByTimeAsync(6000));

      expect(fetches()).toBe(asked);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the reply's own Try again, beside its Proposal's card", () => {
  /** A Conversation whose last reply made `made`, and got no answer from Worker. */
  const besideNoAnswer = (made: Proposal): ConversationDetail => {
    const detail = loaded(made);
    return {
      ...detail,
      messages: detail.messages.map((message) =>
        message.role === "assistant"
          ? { ...message, unanswered: [{ app: "worker" }] }
          : message,
      ),
    };
  };
  const tryAgain = (panel: HTMLElement) =>
    within(panel).queryByRole("button", { name: "Try again" });

  it("is offered while the Proposal has only waited", async () => {
    const { panel } = await opened(besideNoAnswer(proposal));

    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "Worker didn’t answer.",
    );
    expect(tryAgain(panel)).toBeInTheDocument();
  });

  it.each(["asking", "done", "unknown"] as const)(
    "isn't offered once the Proposal is %s: replacing the reply would take its card away",
    async (state) => {
      const { panel } = await opened(
        besideNoAnswer({ ...proposal, state, link: "/time" }),
      );

      expect(within(panel).getByRole("alert")).toHaveTextContent(
        "Worker didn’t answer.",
      );
      expect(tryAgain(panel)).not.toBeInTheDocument();
    },
  );
});
