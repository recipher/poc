import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  useLocation,
} from "react-router";

import type { ConversationDetail } from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

// Which of a reply's links the panel shows as links: only those the server
// lists, whatever the reply's text says.

function Layout() {
  const { button, panel } = useAssistantPanel("worker");
  return (
    <>
      <AssistantButton assistant={button} />
      <Outlet />
      {panel}
    </>
  );
}

function Page() {
  const { pathname } = useLocation();
  return <p data-testid="page">{pathname}</p>;
}

/**
 * The Assistant's routes behind `fetch`: a reply's stream is fed with
 * `send`, and the Conversation `detail()` is listed and opens as it is then.
 */
function stubRoutes(detail?: () => ConversationDetail) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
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
      const opened = detail?.();
      if (opened && String(url).endsWith(`/${opened.id}`)) {
        return Response.json(opened);
      }
      return Response.json({
        conversations: opened
          ? [{ id: opened.id, title: opened.title, updated: "" }]
          : [],
        dailyLimit: { percentUsed: 0, resetsAt: "" },
        deletable: true,
      });
    }),
  );
  return {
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
}

/** The Shell at Job 42, with the panel open. */
async function openPanel() {
  const user = userEvent.setup();
  const router = createMemoryRouter(
    [{ element: <Layout />, children: [{ path: "*", element: <Page /> }] }],
    { initialEntries: ["/worker/jobs/42"] },
  );
  render(<RouterProvider router={router} />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  return { user, panel: screen.getByRole("region", { name: "Assistant" }) };
}

/** The reply on screen, once its Markdown has rendered. */
async function shownReply(panel: HTMLElement) {
  const reply = await within(panel).findByTestId("reply");
  await vi.waitFor(() =>
    expect(within(reply).queryByTestId("plain-reply")).not.toBeInTheDocument(),
  );
  // A frame, for the last of the text.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  return reply;
}

/** A question sent, and `events` streamed back after the Conversation's. */
async function ask(...events: ReplyEvent[]) {
  const routes = stubRoutes();
  const { user, panel } = await openPanel();
  await user.type(
    within(panel).getByRole("textbox", { name: "Message" }),
    "Who is Kenji?{Enter}",
  );
  await routes.send(
    { type: "conversation", id: "c1", title: "Who is Kenji?" },
    ...events,
  );
  return { user, panel, reply: await shownReply(panel), ...routes };
}

const roots = ["/home", "/worker", "/account"];

/** A saved Conversation whose reply wrote `text`. */
const saved = (text: string, links: string[]): ConversationDetail => ({
  id: "c1",
  title: "Who is Kenji?",
  messages: [
    {
      id: "m1",
      role: "user",
      text: "Who is Kenji?",
      created: "2026-12-20T10:00:00.000Z",
      app: "worker",
      location: "/jobs/42",
      pageTitle: "Job 42",
    },
    {
      id: "m2",
      role: "assistant",
      text,
      created: "2026-12-20T10:00:05.000Z",
      endReason: "complete",
    },
  ],
  links,
  replying: false,
  full: false,
});

/** Opens the listed Conversation from the Conversations view. */
async function openSaved(detail: () => ConversationDetail) {
  stubRoutes(detail);
  const { user, panel } = await openPanel();
  await user.click(
    within(panel).getByRole("button", { name: "Conversations" }),
  );
  await user.click(await within(panel).findByText("Who is Kenji?"));
  return { user, panel, reply: await shownReply(panel) };
}

beforeEach(() => {
  window.history.replaceState(null, "", "/worker/jobs/42");
  document.title = "Job 42";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a link in a reply", () => {
  it("is a link, followed in place, when it's one a Tool returned", async () => {
    const { user, panel, reply } = await ask(
      { type: "links", links: roots },
      { type: "lookup", apps: ["worker"] },
      { type: "links", links: [...roots, "/worker/workers/w1"] },
      { type: "text", text: "[Kenji Watanabe](/worker/workers/w1) is one." },
      { type: "end", reason: "complete", apps: ["worker"] },
    );

    const link = within(reply).getByRole("link", { name: "Kenji Watanabe" });
    expect(link).not.toHaveAttribute("target");
    await user.click(link);

    expect(screen.getByTestId("page")).toHaveTextContent("/worker/workers/w1");
    expect(screen.getByRole("region", { name: "Assistant" })).toBe(panel);
  });

  it("is never a link to another site or a mailto address: only its label shows, as ordinary text", async () => {
    const { reply } = await ask(
      { type: "links", links: roots },
      {
        type: "text",
        text: "See [the docs](https://evil.example/?q=secret), [mail us](mailto:a@evil.example) or ![a chart](https://evil.example/chart.png).",
      },
      { type: "end", reason: "complete" },
    );

    expect(reply.querySelector("a, img")).toBe(null);
    expect(reply).toHaveTextContent("See the docs, mail us or a chart.");
    expect(reply.innerHTML).not.toContain("evil.example");
    // No styling: the label sits in its paragraph as the words around it.
    expect(within(reply).getByText(/See the docs, mail us/).tagName).toBe("P");
  });

  it("isn't a link to a Shell address the server didn't list, though another on the same page is", async () => {
    const { reply } = await ask(
      { type: "links", links: [...roots, "/worker/workers/w1"] },
      {
        type: "text",
        text: "[Archive him](/worker/workers/w1/archive) or open [Kenji](/worker/workers/w1), [Worker](/worker) or [Access](/access).",
      },
      { type: "end", reason: "complete" },
    );

    expect(
      within(reply)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/worker/workers/w1", "/worker"]);
    expect(reply).toHaveTextContent(
      "Archive him or open Kenji, Worker or Access.",
    );
    expect(reply.innerHTML).not.toContain("/archive");
  });

  it("becomes one as soon as the server lists it, and stops being one when a later list leaves it out", async () => {
    const { reply, send } = await ask({
      type: "text",
      text: "[Kenji](/worker/workers/w1)",
    });
    expect(within(reply).queryByRole("link")).not.toBeInTheDocument();

    await send({ type: "links", links: ["/worker/workers/w1"] });
    expect(within(reply).getByRole("link", { name: "Kenji" })).toBeVisible();

    await send({ type: "links", links: [] });
    expect(within(reply).queryByRole("link")).not.toBeInTheDocument();
    expect(reply).toHaveTextContent("Kenji");
  });
});

describe("a link in a Conversation opened again", () => {
  it("is a link only if the server lists it now, old replies included", async () => {
    const { reply } = await openSaved(() =>
      saved(
        "[Kenji](/worker/workers/w1), [the docs](https://example.com/docs) and [Holidays](/holidays).",
        ["/home", "/worker", "/worker/workers/w1"],
      ),
    );

    expect(
      within(reply)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/worker/workers/w1"]);
    expect(reply).toHaveTextContent("Kenji, the docs and Holidays.");
  });

  it("shows no links at all for a Conversation the server lists none for", async () => {
    const { reply } = await openSaved(() =>
      saved("[Kenji](/worker/workers/w1) in [Worker](/worker).", []),
    );

    expect(within(reply).queryByRole("link")).not.toBeInTheDocument();
    expect(reply).toHaveTextContent("Kenji in Worker.");
  });
});
