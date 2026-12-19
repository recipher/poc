import { AssistantButton } from "@poc/chrome/components/assistant-button";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

// What the panel does when the reply's stream asks it to open a page.

const brightside: ReplyEvent = {
  type: "navigate",
  address: "/account/accounts/a1",
  name: "Brightside Homes",
};

function Shell({
  onOpenPage,
  shellUrl,
}: {
  onOpenPage?: (address: string) => void;
  shellUrl?: string;
}) {
  const { button, panel } = useAssistantPanel("worker", {
    onOpenPage,
    shellUrl,
  });
  return (
    <>
      <AssistantButton assistant={button} />
      {panel}
    </>
  );
}

/** The Assistant's routes behind `fetch`: a reply's stream is fed with `send`. */
function stubRoutes() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_, init) => {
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
      return Response.json({
        conversations: [],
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

/** The panel, open, with a request sent and its reply on the way. */
async function ask(shell: { shellUrl?: string; follows?: boolean } = {}) {
  const routes = stubRoutes();
  const onOpenPage = vi.fn<(address: string) => void>();
  const user = userEvent.setup();
  render(
    <Shell
      shellUrl={shell.shellUrl}
      onOpenPage={shell.follows === false ? undefined : onOpenPage}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  const message = within(panel).getByRole("textbox", { name: "Message" });
  await user.type(message, "Take me to Brightside Homes{Enter}");
  await routes.send({ type: "conversation", id: "c1", title: "Take me" });
  return { user, panel, onOpenPage, ...routes };
}

describe("when the reply asks to open a page", () => {
  it("opens it once, saying so on the status line, then “Opened” under the reply", async () => {
    const { panel, onOpenPage, send } = await ask();

    await send(brightside);
    expect(onOpenPage).toHaveBeenCalledExactlyOnceWith("/account/accounts/a1");
    expect(within(panel).getByTestId("status-line")).toHaveTextContent(
      "Opening Brightside Homes…",
    );
    expect(within(panel).queryByText("Opened")).not.toBeInTheDocument();

    await send({ type: "text", text: "I asked for the page to open." });
    expect(within(panel).queryByTestId("status-line")).not.toBeInTheDocument();
    expect(within(panel).getByText("Opened")).toBeInTheDocument();

    await send({ type: "end", reason: "complete" });
    expect(within(panel).getByText("Opened")).toBeInTheDocument();
    expect(within(panel).queryByText(/^From /)).not.toBeInTheDocument();
    expect(onOpenPage).toHaveBeenCalledOnce();
  });

  it("changes the status line in place for a lookup after it", async () => {
    const { panel, send } = await ask();

    await send(brightside, { type: "lookup", apps: ["worker"] });

    expect(within(panel).getAllByTestId("status-line")).toHaveLength(1);
    expect(within(panel).getByTestId("status-line")).toHaveTextContent(
      "Looking in Worker…",
    );
  });

  it("announces it in the polite live region", async () => {
    const { send } = await ask();
    const region = () => document.querySelector("[aria-live='polite']");

    await send(brightside);
    expect(region()).toHaveTextContent("Opening Brightside Homes…");

    await send({ type: "text", text: "Asked." });
    expect(region()).toBeEmptyDOMElement();
  });

  it("opens it while minimised, saying so on the pill", async () => {
    const { user, panel, onOpenPage, send } = await ask();
    await user.click(within(panel).getByRole("button", { name: "Minimise" }));

    await send(brightside);

    expect(onOpenPage).toHaveBeenCalledExactlyOnceWith("/account/accounts/a1");
    expect(
      screen.getByRole("button", {
        name: "Show the Assistant: Opening Brightside Homes…",
      }),
    ).toBeInTheDocument();
  });

  it("opens it while closed, and says “Opened” once the panel is shown again", async () => {
    const { user, panel, onOpenPage, send } = await ask();
    await user.click(within(panel).getByRole("button", { name: "Close" }));

    await send(brightside, { type: "text", text: "Asked." });

    expect(onOpenPage).toHaveBeenCalledExactlyOnceWith("/account/accounts/a1");
    await user.click(screen.getByRole("button", { name: "Assistant" }));
    expect(
      within(screen.getByRole("region", { name: "Assistant" })).getByText(
        "Opened",
      ),
    ).toBeInTheDocument();
  });

  it("stays put in a Bridged Shell, with no “Opened”", async () => {
    const { panel, onOpenPage, send } = await ask({
      shellUrl: "https://poc.example",
    });

    await send(
      brightside,
      { type: "text", text: "Here is the link." },
      { type: "end", reason: "complete" },
    );

    expect(onOpenPage).not.toHaveBeenCalled();
    expect(within(panel).queryByText("Opened")).not.toBeInTheDocument();
    expect(within(panel).getByText("Here is the link.")).toBeInTheDocument();
  });

  it("stays put where the Shell gives it no way to open a page", async () => {
    const { panel, send } = await ask({ follows: false });

    await send(brightside, { type: "text", text: "Here is the link." });

    expect(within(panel).queryByText("Opened")).not.toBeInTheDocument();
    expect(within(panel).queryByTestId("status-line")).not.toBeInTheDocument();
  });

  it("stays put once the User has started another Conversation", async () => {
    const { user, panel, onOpenPage, send } = await ask();
    await user.click(
      within(panel).getByRole("button", { name: "New Conversation" }),
    );

    await send(brightside);

    expect(onOpenPage).not.toHaveBeenCalled();
  });
});
