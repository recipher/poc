import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationDetail } from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

// What the panel shows while the Assistant looks things up, and after.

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
          ? [{ id: detail.id, title: detail.title, updated: "" }]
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

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The panel, open, with a question sent and its reply on the way. */
async function ask(routes = stubRoutes()) {
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  const message = within(panel).getByRole("textbox", { name: "Message" });
  await user.type(message, "How many Workers are called Kenji?{Enter}");
  await routes.send({ type: "conversation", id: "c1", title: "How many" });
  return { user, panel, message, ...routes };
}

describe("while the Assistant looks things up", () => {
  it("shows one status line that changes in place and goes once text starts", async () => {
    const { panel, send } = await ask();
    expect(within(panel).queryByTestId("status-line")).not.toBeInTheDocument();

    await send({ type: "lookup", apps: ["worker"] });
    expect(within(panel).getByTestId("status-line")).toHaveTextContent(
      "Looking in Worker…",
    );

    await send({ type: "lookup", apps: ["worker", "account"] });
    expect(within(panel).getAllByTestId("status-line")).toHaveLength(1);
    expect(within(panel).getByTestId("status-line")).toHaveTextContent(
      "Looking in Account and Worker…",
    );

    await send({ type: "text", text: "There are 2." });
    expect(within(panel).queryByTestId("status-line")).not.toBeInTheDocument();
    expect(within(panel).getByText("There are 2.")).toBeInTheDocument();
  });

  it("names the Apps under the finished reply, and not before", async () => {
    const { panel, send } = await ask();

    await send(
      { type: "lookup", apps: ["worker"] },
      { type: "text", text: "There are 2." },
    );
    expect(within(panel).queryByText("From Worker")).not.toBeInTheDocument();

    await send({ type: "end", reason: "complete", apps: ["worker"] });
    expect(within(panel).getByText("From Worker")).toBeInTheDocument();
  });

  it("names several Apps in alphabetical order", async () => {
    const { panel, send } = await ask();

    await send({
      type: "end",
      reason: "complete",
      apps: ["worker", "time", "account"],
    });

    expect(
      within(panel).getByText("From Account, Time and Worker"),
    ).toBeInTheDocument();
  });

  it("names no App under a reply that looked nothing up", async () => {
    const { panel, send } = await ask();

    await send(
      { type: "text", text: "Hello." },
      { type: "end", reason: "complete" },
    );

    expect(within(panel).queryByText(/^From /)).not.toBeInTheDocument();
  });

  it("announces each lookup in one polite live region, and never moves focus", async () => {
    const { message, send } = await ask();
    const region = () => document.querySelectorAll("[aria-live='polite']");
    expect(region()).toHaveLength(1);
    expect(region()[0]).toBeEmptyDOMElement();
    expect(message).toHaveFocus();

    await send({ type: "lookup", apps: ["worker"] });
    expect(region()).toHaveLength(1);
    expect(region()[0]).toHaveTextContent("Looking in Worker…");
    expect(message).toHaveFocus();

    await send({ type: "lookup", apps: ["account"] });
    expect(region()[0]).toHaveTextContent("Looking in Account…");

    await send({ type: "text", text: "There" });
    expect(region()[0]).toBeEmptyDOMElement();
    expect(message).toHaveFocus();
  });

  it("says where it's looking on the minimised pill, then that it's replying", async () => {
    const { user, panel, send } = await ask();
    await user.click(within(panel).getByRole("button", { name: "Minimise" }));

    await send({ type: "lookup", apps: ["worker"] });
    expect(
      screen.getByRole("button", {
        name: "Show the Assistant: Looking in Worker…",
      }),
    ).toBeInTheDocument();

    await send({ type: "text", text: "There" });
    expect(
      screen.getByRole("button", { name: "Show the Assistant: Replying…" }),
    ).toBeInTheDocument();
  });

  it("drops the status line when the reply ends without text", async () => {
    const { panel, send } = await ask();

    await send(
      { type: "lookup", apps: ["worker"] },
      { type: "end", reason: "failed" },
    );

    expect(within(panel).queryByTestId("status-line")).not.toBeInTheDocument();
    expect(within(panel).getByRole("alert")).toBeInTheDocument();
  });
});

describe("an earlier Conversation", () => {
  it("names the Apps under each reply that looked things up", async () => {
    stubRoutes({
      id: "c1",
      title: "How many Workers",
      links: [],
      replying: false,
      full: false,
      messages: [
        {
          id: "m1",
          role: "user",
          text: "How many Workers are called Kenji?",
          created: "",
          app: "worker",
          location: "/",
          pageTitle: "Workers",
        },
        {
          id: "m2",
          role: "assistant",
          text: "There are 2.",
          created: "",
          endReason: "complete",
          apps: ["worker"],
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
    await user.click(await within(panel).findByText("How many Workers"));

    expect(await within(panel).findByText("From Worker")).toBeInTheDocument();
  });
});
