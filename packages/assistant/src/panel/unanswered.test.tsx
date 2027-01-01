import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationDetail, UnansweredApp } from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

// What the panel shows under a reply whose App didn't answer.

function Shell() {
  const { button, panel } = useAssistantPanel("worker");
  return (
    <>
      <AssistantButton assistant={button} />
      {panel}
    </>
  );
}

/**
 * The Assistant's routes behind `fetch`: a reply's stream is fed with
 * `send`, the Conversations list holds `listed`, and one opens as `detail`.
 */
function stubRoutes(detail?: ConversationDetail) {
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
      if (detail && String(url).endsWith(`/${detail.id}`)) {
        return Response.json(detail);
      }
      return Response.json({
        conversations: detail
          ? [
              {
                id: detail.id,
                title: detail.title,
                updated: "2026-12-10T09:00:00.000Z",
              },
            ]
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

beforeEach(() => {
  window.history.replaceState(null, "", "/worker");
  document.title = "Workers";
});

/** The panel, open, with a question sent and its reply on the way. */
async function ask(routes = stubRoutes()) {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  const message = within(panel).getByRole("textbox", { name: "Message" });
  await user.type(message, "What Leave do I have left?{Enter}");
  await routes.send({ type: "conversation", id: "c1", title: "How many" });
  return { user, panel, message, ...routes };
}

/** The reply ends complete, with `unanswered` the Apps that didn't answer. */
const ended = (unanswered: UnansweredApp[], apps?: string[]): ReplyEvent[] => [
  { type: "text", text: "I couldn't check everything." },
  { type: "end", reason: "complete", unanswered, ...(apps && { apps }) },
];

/** The bodies posted to the reply route, oldest first. */
const posted = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init!.body)) as unknown);

describe("under a reply whose App didn't answer", () => {
  it("says which App didn't answer, as an alert with Try again", async () => {
    const { panel, send } = await ask();

    await send(...ended([{ app: "time" }]));

    const alert = within(panel).getByRole("alert");
    expect(alert).toHaveTextContent("Time didn’t answer.");
    expect(
      within(alert).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("names several Apps in one sentence", async () => {
    const { panel, send } = await ask();

    await send(...ended([{ app: "time" }, { app: "entities" }]));

    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "Time and Legal Entities didn’t answer.",
    );
  });

  it("says an App is down for maintenance, with no Try again, when that's the only cause", async () => {
    const { panel, send } = await ask();

    await send(...ended([{ app: "time", maintenance: true }]));

    const alert = within(panel).getByRole("alert");
    expect(alert).toHaveTextContent("Time is down for Maintenance.");
    expect(
      within(alert).queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("says both, with Try again, when one App didn't answer and another is in Maintenance", async () => {
    const { panel, send } = await ask();

    await send(
      ...ended([{ app: "time", maintenance: true }, { app: "entities" }]),
    );

    const alert = within(panel).getByRole("alert");
    expect(alert).toHaveTextContent(
      "Legal Entities didn’t answer. Time is down for Maintenance.",
    );
    expect(
      within(alert).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("names only the Apps that answered after From", async () => {
    const { panel, send } = await ask();

    await send(...ended([{ app: "time" }], ["worker"]));

    expect(within(panel).getByText("From Worker")).toBeInTheDocument();
    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "Time didn’t answer.",
    );
  });

  it("shows nothing until the reply has ended", async () => {
    const { panel, send } = await ask();

    await send({ type: "text", text: "I couldn't check everything." });

    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("drops the alert once the User carries on, so only the Conversation's last reply has one", async () => {
    const { user, panel, message, send } = await ask();
    await send(...ended([{ app: "time" }]));

    await user.type(message, "Never mind{Enter}");

    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(
      within(panel).getByText("I couldn't check everything."),
    ).toBeInTheDocument();
  });

  it("replies afresh in the old reply's place on Try again", async () => {
    const { user, panel, send } = await ask();
    await send(...ended([{ app: "time" }], ["worker"]));

    await user.click(within(panel).getByRole("button", { name: "Try again" }));

    expect(posted().at(-1)).toMatchObject({
      conversationId: "c1",
      retry: true,
      text: "What Leave do I have left?",
    });
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(
      within(panel).queryByText("I couldn't check everything."),
    ).not.toBeInTheDocument();
    expect(within(panel).queryByText("From Worker")).not.toBeInTheDocument();

    await send(
      { type: "conversation", id: "c1", title: "What Leave" },
      { type: "text", text: "You have 12 days left." },
      { type: "end", reason: "complete", apps: ["time"] },
    );

    expect(
      within(panel).getByText("You have 12 days left."),
    ).toBeInTheDocument();
    expect(within(panel).getByText("From Time")).toBeInTheDocument();
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("an earlier Conversation whose last reply had an App that didn't answer", () => {
  it("shows the alert and Try again under it when it's opened", async () => {
    stubRoutes({
      id: "c1",
      title: "What Leave",
      replying: false,
      full: false,
      links: [],
      messages: [
        {
          id: "m1",
          role: "user",
          text: "What Leave do I have left?",
          created: "",
          app: "worker",
          location: "/",
          pageTitle: "Workers",
        },
        {
          id: "m2",
          role: "assistant",
          text: "I couldn't check Time.",
          created: "",
          endReason: "complete",
          unanswered: [{ app: "time" }],
        },
      ],
    });
    const user = userEvent.setup();
    render(<Shell />);
    await user.click(screen.getByRole("button", { name: "Assistant" }));
    const panel = screen.getByRole("region", { name: "Assistant" });

    await user.click(
      within(panel).getByRole("button", { name: "Conversations" }),
    );
    await user.click(await within(panel).findByText("What Leave"));

    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent("Time didn’t answer.");
    expect(
      within(alert).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });
});
