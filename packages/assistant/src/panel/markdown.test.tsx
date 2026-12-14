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

import { encodeReplyEvent, type ReplyEvent } from "../sse.ts";
import { useAssistantPanel } from "./use-assistant-panel.tsx";

/**
 * The Shell's layout, in a memory router: the header's button, the panel,
 * and the page, which says where the router is.
 */
function Layout({ shellUrl }: { shellUrl?: string }) {
  const { button, panel } = useAssistantPanel("worker", { shellUrl });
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
 * The routes behind `fetch`: the reply route's POST gets `reply()`, and the
 * Conversations list's GET, which the panel makes as it opens, answers none,
 * with nothing used.
 */
function stubRoutes(reply: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (_url, init) =>
      init?.method === "POST"
        ? reply()
        : Response.json({
            conversations: [],
            dailyLimit: { percentUsed: 0, resetsAt: "" },
          }),
    ),
  );
}

/** A reply route stubbed behind `fetch` that sends `reply` in one piece. */
function stubReply(reply: string, reason: "complete" | "failed" = "complete") {
  const events: ReplyEvent[] = [
    { type: "conversation", id: "c1", title: "Question" },
    { type: "text", text: reply },
    { type: "end", reason },
  ];
  stubRoutes(
    () =>
      new Response(events.map(encodeReplyEvent).join(""), {
        headers: { "Content-Type": "text/event-stream" },
      }),
  );
}

/** Opens the panel, sends a question, and waits for `reply` to render. */
async function ask(
  reply: string,
  {
    reason,
    question = "Question",
    shellUrl,
  }: {
    reason?: "complete" | "failed";
    question?: string;
    /** The Shell's URL, in a Bridged Shell. */
    shellUrl?: string;
  } = {},
) {
  stubReply(reply, reason);
  const user = userEvent.setup();
  const router = createMemoryRouter(
    [
      {
        element: <Layout shellUrl={shellUrl} />,
        children: [{ path: "*", element: <Page /> }],
      },
    ],
    { initialEntries: ["/worker/jobs/42"] },
  );
  render(<RouterProvider router={router} />);
  await user.click(screen.getByRole("button", { name: "Assistant" }));
  const panel = screen.getByRole("region", { name: "Assistant" });
  await user.type(
    within(panel).getByRole("textbox", { name: "Message" }),
    `${question}{Enter}`,
  );
  const shown = await within(panel).findByTestId("reply");
  await vi.waitFor(() =>
    expect(within(shown).queryByTestId("plain-reply")).not.toBeInTheDocument(),
  );
  return { user, panel, reply: shown };
}

beforeEach(() => {
  window.history.replaceState(null, "", "/worker/jobs/42");
  document.title = "Job 42";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a reply's Markdown", () => {
  it("renders paragraphs, bold, italic, strikethrough and inline code", async () => {
    const { reply } = await ask(
      "First **bold** and *italic*.\n\nSecond ~~gone~~ with `code`.",
    );

    expect(reply.querySelectorAll("p")).toHaveLength(2);
    expect(within(reply).getByText("bold").tagName).toBe("STRONG");
    expect(within(reply).getByText("italic").tagName).toBe("EM");
    expect(within(reply).getByText("gone").tagName).toBe("DEL");
    expect(within(reply).getByText("code").tagName).toBe("CODE");
  });

  it("renders lists, headings no bigger than bold body text, and blockquotes", async () => {
    const { reply } = await ask(
      "# Steps\n\n1. Open Worker\n2. Choose Add\n\n- one\n- two\n\n> Quoted",
    );

    const heading = within(reply).getByRole("heading", { name: "Steps" });
    expect(heading).toHaveClass("text-sm", "font-semibold");
    expect(within(reply).getAllByRole("list")).toHaveLength(2);
    expect(within(reply).getAllByRole("listitem")).toHaveLength(4);
    expect(within(reply).getByText("Quoted").closest("blockquote")).not.toBe(
      null,
    );
  });

  it("renders a table that scrolls sideways", async () => {
    const { reply } = await ask(
      "| App | For |\n| --- | --- |\n| Worker | Workers |",
    );

    const table = within(reply).getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: "App" }),
    ).toBeVisible();
    expect(within(table).getByRole("cell", { name: "Workers" })).toBeVisible();
    expect(table.parentElement).toHaveClass("overflow-x-auto");
  });

  it("doesn't render math, diagrams or footnotes", async () => {
    const { reply } = await ask(
      "Sum $$x^2$$ here.[^1]\n\n[^1]: The note.\n\n```mermaid\ngraph TD; A-->B\n```",
    );

    expect(reply).toHaveTextContent("Sum $$x^2$$ here.[^1]");
    expect(reply).toHaveTextContent("[^1]: The note.");
    expect(reply.querySelector("sup, section, math")).toBe(null);
    expect(within(reply).getByText("graph TD; A-->B").closest("pre")).not.toBe(
      null,
    );
  });
});

describe("a reply's code blocks", () => {
  it("shows the fence's language, scrolls sideways and isn't highlighted", async () => {
    const { reply } = await ask("```ts\nconst a = 1;\n```");

    const code = within(reply).getByText("const a = 1;");
    expect(code.closest("pre")).toHaveClass("overflow-x-auto");
    expect(code.children).toHaveLength(0);
    expect(reply).toHaveTextContent("ts");
  });

  it("copies a code block's text, then says so for 2 s", async () => {
    const { user, reply } = await ask("```\nnpm test\n```\n\nThen push.");

    await user.click(within(reply).getByRole("button", { name: "Copy" }));

    expect(await navigator.clipboard.readText()).toBe("npm test");
    expect(within(reply).getByRole("button", { name: "Copied" })).toBeVisible();
    await vi.waitFor(
      () =>
        expect(
          within(reply).getByRole("button", { name: "Copy" }),
        ).toBeVisible(),
      { timeout: 3000 },
    );
  });
});

describe("a reply's safety", () => {
  it("shows raw HTML as text, running nothing", async () => {
    const { reply } = await ask(
      'Hello <b>there</b> <script>alert(1)</script>\n\n<img src="https://example.com/x.png" onerror="alert(1)">',
    );

    expect(reply.querySelector("b, script, img")).toBe(null);
    expect(reply).toHaveTextContent("Hello <b>there</b>");
    expect(reply).toHaveTextContent('<img src="https://example.com/x.png"');
  });

  it("turns an image into a link labelled with its alt text, loading nothing", async () => {
    const { reply } = await ask("![A chart](https://example.com/chart.png)");

    expect(reply.querySelector("img")).toBe(null);
    expect(
      within(reply).getByRole("link", { name: /A chart/ }),
    ).toHaveAttribute("href", "https://example.com/chart.png");
  });

  it("links only http, https and mailto, showing any other URL as text", async () => {
    const { reply } = await ask(
      "[web](https://example.com) [mail](mailto:a@example.com) [bad](javascript:alert(1)) [data](data:text/html,hi) [rel](jobs/42) ![pic](javascript:alert(1))",
    );

    expect(within(reply).getByRole("link", { name: /web/ })).toHaveAttribute(
      "href",
      "https://example.com",
    );
    expect(within(reply).getByRole("link", { name: /mail/ })).toHaveAttribute(
      "href",
      "mailto:a@example.com",
    );
    expect(within(reply).getAllByRole("link")).toHaveLength(2);
    expect(reply).toHaveTextContent("bad data rel pic");
  });
});

describe("a reply's links", () => {
  it("opens another site in a new tab, saying so", async () => {
    const { reply } = await ask("See [the docs](https://example.com/docs).");

    const link = within(reply).getByRole("link", {
      name: "the docs (opens in a new tab)",
    });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link.querySelector("svg")).toHaveClass("size-4");
  });

  it("goes to a Shell link in place, with the panel staying open", async () => {
    const { user, panel, reply } = await ask(
      "Open [Accounts](/account/accounts) or [this Job](http://localhost:3000/worker/jobs/42?tab=notes).",
    );

    const accounts = within(reply).getByRole("link", { name: "Accounts" });
    expect(accounts).not.toHaveAttribute("target");
    await user.click(accounts);

    expect(screen.getByTestId("page")).toHaveTextContent("/account/accounts");
    expect(panel).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Assistant" })).toBe(panel);

    await user.click(within(reply).getByRole("link", { name: "this Job" }));
    expect(screen.getByTestId("page")).toHaveTextContent("/worker/jobs/42");
  });

  it("leaves a Bridge for a Shell link's Shell URL, in the whole window", async () => {
    const { reply } = await ask(
      "Open [Accounts](/account/accounts) or [this Job](http://localhost:3000/worker/jobs/42?tab=notes).",
      { shellUrl: "https://poc.example" },
    );

    const accounts = within(reply).getByRole("link", { name: "Accounts" });
    expect(accounts).toHaveAttribute(
      "href",
      "https://poc.example/account/accounts",
    );
    expect(accounts).toHaveAttribute("target", "_top");
    expect(
      within(reply).getByRole("link", { name: "this Job" }),
    ).toHaveAttribute("href", "https://poc.example/worker/jobs/42?tab=notes");
  });

  it("leaves a modified click on a Shell link to the browser", async () => {
    const { user, reply } = await ask("Open [Accounts](/account/accounts).");
    // jsdom would follow the link into a "new tab": stop it there, once the
    // panel has had the click.
    let leftToTheBrowser: boolean | undefined;
    document.addEventListener(
      "click",
      (event) => {
        leftToTheBrowser = !event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );

    await user.keyboard("{Control>}");
    await user.click(within(reply).getByRole("link", { name: "Accounts" }));
    await user.keyboard("{/Control}");

    expect(leftToTheBrowser).toBe(true);
    expect(screen.getByTestId("page")).toHaveTextContent("/worker/jobs/42");
  });
});

describe("a reply as it streams", () => {
  it("re-renders at most once an animation frame, with the cursor after the last block", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
      frames.push(frame),
    );
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const encoder = new TextEncoder();
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const send = (event: ReplyEvent) =>
      stream.enqueue(encoder.encode(encodeReplyEvent(event)));
    stubRoutes(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({ start: (c) => void (stream = c) }),
        ),
    );
    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: "*", element: <Layout /> }]);
    render(<RouterProvider router={router} />);
    await user.click(screen.getByRole("button", { name: "Assistant" }));
    const panel = screen.getByRole("region", { name: "Assistant" });
    await user.type(
      within(panel).getByRole("textbox", { name: "Message" }),
      "Question{Enter}",
    );

    send({ type: "text", text: "One **bold**" });
    const reply = await within(panel).findByTestId("reply");
    await within(reply).findByText("bold", { selector: "strong" });
    send({ type: "text", text: " two" });
    send({ type: "text", text: " three" });
    await vi.waitFor(() => expect(frames).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(frames).toHaveLength(1);
    expect(reply).toHaveTextContent(/^One bold$/);

    act(() => frames.shift()!(0));
    expect(reply).toHaveTextContent(/^One bold two three$/);
    expect(reply.nextElementSibling).toBe(within(panel).getByTestId("cursor"));
  });

  it("renders whatever a failed reply has", async () => {
    const { panel, reply } = await ask("Partly **done**", { reason: "failed" });

    expect(within(reply).getByText("done").tagName).toBe("STRONG");
    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "The reply stopped part-way.",
    );
  });

  it("keeps the User's own messages as plain text", async () => {
    const { panel } = await ask("Fine.", { question: "Is **this** bold?" });

    expect(within(panel).getByText("Is **this** bold?").tagName).toBe("DIV");
  });
});
