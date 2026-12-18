import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationDetail } from "../index.ts";
import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

// What the panel shows under a reply that ran out of length.

function Shell() {
  const { button, panel } = useAssistantPanel("worker");
  return (
    <>
      <AssistantButton assistant={button} />
      {panel}
    </>
  );
}

/** The Assistant's routes behind `fetch`: one reply's stream, or `detail`. */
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
  return async (...events: ReplyEvent[]) => {
    await act(async () => {
      for (const event of events) {
        controller.enqueue(encoder.encode(encodeReplyEvent(event)));
      }
      controller.close();
      await new Promise((resolve) => setTimeout(resolve));
    });
  };
}

/** The panel, open, with a question sent and its reply ended by `events`. */
async function replied(...events: ReplyEvent[]) {
  const send = stubRoutes();
  const user = userEvent.setup();
  render(<Shell />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  const message = within(panel).getByRole("textbox", { name: "Message" });
  await user.type(message, "Who are the Workers?{Enter}");
  await send({ type: "conversation", id: "c1", title: "Who are" }, ...events);
  return panel;
}

beforeEach(() => {
  window.history.replaceState(null, "", "/worker");
  document.title = "Workers";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a reply that ran out of length", () => {
  it("says it was cut short beneath it, with no alert", async () => {
    const panel = await replied(
      { type: "text", text: "The Workers are Kenji and" },
      { type: "end", reason: "complete", cutOff: true },
    );

    expect(
      within(panel).getByText("This reply was cut short"),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(
      within(panel).queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("says nothing under a reply that finished", async () => {
    const panel = await replied(
      { type: "text", text: "Kenji and Aiko." },
      { type: "end", reason: "complete" },
    );

    expect(
      within(panel).queryByText("This reply was cut short"),
    ).not.toBeInTheDocument();
  });

  it("still says so when the Conversation is opened again", async () => {
    stubRoutes({
      id: "c1",
      title: "Who are the Workers",
      replying: false,
      full: false,
      links: [],
      messages: [
        {
          id: "m1",
          role: "user",
          text: "Who are the Workers?",
          created: "",
          app: "worker",
          location: "/",
          pageTitle: "Workers",
        },
        {
          id: "m2",
          role: "assistant",
          text: "The Workers are Kenji and",
          created: "",
          endReason: "complete",
          cutOff: true,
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
    await user.click(await within(panel).findByText("Who are the Workers"));

    expect(
      await within(panel).findByText("This reply was cut short"),
    ).toBeInTheDocument();
  });
});
