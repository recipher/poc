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
 * The Shell's layout, in a memory router: the Shell header's button, the panel,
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

/**
 * A reply route stubbed behind `fetch` that sends `reply` in one piece,
 * after the `links` it may show as links.
 */
function stubReply(
  reply: string,
  reason: "complete" | "failed" = "complete",
  links: string[] = [],
) {
  const events: ReplyEvent[] = [
    { type: "conversation", id: "c1", title: "Question" },
    { type: "links", links },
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
    links,
  }: {
    reason?: "complete" | "failed";
    question?: string;
    /** The Shell's URL, in a Bridged Shell. */
    shellUrl?: string;
    /** The addresses the server allows as links. */
    links?: string[];
  } = {},
) {
  stubReply(reply, reason, links);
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
    const { reply } = await ask(
      "![A chart](/worker/chart.png) ![Another](https://example.com/chart.png)",
      { links: ["/worker/chart.png"] },
    );

    expect(reply.querySelector("img")).toBe(null);
    expect(within(reply).getByRole("link")).toHaveAttribute(
      "href",
      "/worker/chart.png",
    );
    expect(reply).toHaveTextContent("A chart Another");
  });

  it("links nothing that isn't a Shell address, showing any other URL as its label", async () => {
    const { reply } = await ask(
      "[web](https://example.com) [mail](mailto:a@example.com) [bad](javascript:alert(1)) [data](data:text/html,hi) [rel](jobs/42) [other](//example.com/worker) ![pic](javascript:alert(1))",
      { links: ["/worker", "jobs/42", "//example.com/worker"] },
    );

    expect(within(reply).queryByRole("link")).not.toBeInTheDocument();
    expect(reply).toHaveTextContent("web mail bad data rel other pic");
  });
});

describe("a reply's links", () => {
  const allowed = ["/account/accounts", "/worker/jobs/42?tab=notes"];

  it("goes to a Shell link in place, with the panel staying open", async () => {
    const { user, panel, reply } = await ask(
      "Open [Accounts](/account/accounts) or [this Job](http://localhost:3000/worker/jobs/42?tab=notes).",
      { links: allowed },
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
      { shellUrl: "https://poc.example", links: allowed },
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
    const { user, reply } = await ask("Open [Accounts](/account/accounts).", {
      links: allowed,
    });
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

describe("an allowed address written out in a reply", () => {
  const worker = "/worker/workers/w1";

  it("is shown as a link to it, labelled with the address", async () => {
    const { user, reply } = await ask(`Kenji is at ${worker} now.`, {
      links: [worker],
    });

    const link = within(reply).getByRole("link", { name: worker });
    expect(reply).toHaveTextContent(`Kenji is at ${worker} now.`);
    await user.click(link);
    expect(screen.getByTestId("page")).toHaveTextContent(worker);
  });

  /** Where each of the reply's links goes, in order. */
  const hrefs = (reply: HTMLElement) =>
    within(reply)
      .queryAllByRole("link")
      .map((link) => link.getAttribute("href"));

  it("is a link when it's the whole of some inline code, and stays code", async () => {
    const { reply } = await ask(
      `Kenji is at \`${worker}\`, not \`${worker} \` or \`cd ${worker}\`.`,
      { links: [worker] },
    );

    expect(hrefs(reply)).toEqual([worker]);
    const link = within(reply).getByRole("link", { name: worker });
    expect(link.firstElementChild?.tagName).toBe("CODE");
    expect(reply.querySelectorAll("code")).toHaveLength(3);
  });

  it("leaves the brackets, quotes and sentence punctuation around it out of the link", async () => {
    const { reply } = await ask(
      `See ${worker}. Or (${worker}), '${worker}', “${worker}”; **${worker}**!\n\n- ${worker}:\n- ${worker}?`,
      { links: [worker] },
    );

    expect(hrefs(reply)).toEqual(Array(7).fill(worker));
    expect(
      within(reply)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(Array(7).fill(worker));
    expect(reply).toHaveTextContent(`See ${worker}. Or (${worker}), '`);
  });

  it("stays text when the server doesn't allow it, in a reply's text or in code", async () => {
    const { reply } = await ask(
      `Archive him at ${worker}/archive or \`/worker/workers/w2\`, or see //evil.example/x.`,
      { links: [worker, "//evil.example/x"] },
    );

    expect(hrefs(reply)).toEqual([]);
    expect(reply).toHaveTextContent(
      `Archive him at ${worker}/archive or /worker/workers/w2, or see //evil.example/x.`,
    );
  });

  it("is never found inside a longer address, or a longer word", async () => {
    const { reply } = await ask(
      `Not /worker/workers/w2, ${worker}2, ${worker}?tab=notes, ${worker}#top, ${worker}.csv, x${worker}, example.com${worker} or ftp://host${worker}, but /worker.`,
      { links: ["/worker", worker] },
    );

    expect(hrefs(reply)).toEqual(["/worker"]);
  });

  it("is the longest allowed address that fits, where a shorter one is allowed too", async () => {
    const { reply } = await ask(
      `Kenji is at ${worker}, his Notes at ${worker}/notes. All in /worker.`,
      { links: ["/worker", "/worker/workers", worker, `${worker}/notes`] },
    );

    expect(hrefs(reply)).toEqual([worker, `${worker}/notes`, "/worker"]);
  });

  it("stays code inside a fenced code block", async () => {
    const { reply } = await ask(`\`\`\`\n${worker}\n\`\`\`\n\nThen ${worker}`, {
      links: [worker],
    });

    expect(hrefs(reply)).toEqual([worker]);
    expect(within(reply).getByRole("link").closest("pre")).toBe(null);
    expect(reply.querySelector("pre")).toHaveTextContent(worker);
  });

  it("isn't linked again inside a link, whether that link is allowed or not", async () => {
    const { reply } = await ask(
      `[${worker}](${worker}), [Kenji at ${worker}](${worker}) and [${worker}](https://evil.example/).`,
      { links: [worker] },
    );

    expect(hrefs(reply)).toEqual([worker, worker]);
    expect(reply.querySelector("a a")).toBe(null);
    expect(reply).toHaveTextContent(
      `${worker}, Kenji at ${worker} and ${worker}.`,
    );
  });

  it("leaves a Bridge for its Shell URL, as a Markdown link does", async () => {
    const { reply } = await ask(`Kenji is at ${worker}.`, {
      shellUrl: "https://poc.example",
      links: [worker],
    });

    const link = within(reply).getByRole("link", { name: worker });
    expect(link).toHaveAttribute("href", `https://poc.example${worker}`);
    expect(link).toHaveAttribute("target", "_top");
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

  it("leaves an address at the end of the text as text until more follows or the reply ends, so a shorter allowed one is never a link for a moment", async () => {
    const encoder = new TextEncoder();
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const send = async (...events: ReplyEvent[]) => {
      for (const event of events) {
        stream.enqueue(encoder.encode(encodeReplyEvent(event)));
      }
      // A frame, for the text to be shown.
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    };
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
    const links = () =>
      within(panel)
        .queryAllByRole("link")
        .map((link) => link.getAttribute("href"));

    await send(
      { type: "links", links: ["/worker", "/worker/workers/w1"] },
      { type: "text", text: "Kenji is at /worker" },
    );
    const reply = await within(panel).findByTestId("reply");
    await vi.waitFor(() =>
      expect(
        within(reply).queryByTestId("plain-reply"),
      ).not.toBeInTheDocument(),
    );
    expect(reply).toHaveTextContent("Kenji is at /worker");
    expect(links()).toEqual([]);

    await send({ type: "text", text: "/workers/w1" });
    await vi.waitFor(() => expect(reply).toHaveTextContent(/w1$/));
    expect(links()).toEqual([]);

    await send({ type: "text", text: " and in /worker" });
    await vi.waitFor(() => expect(reply).toHaveTextContent(/and in \/worker$/));
    expect(links()).toEqual(["/worker/workers/w1"]);

    await send({ type: "end", reason: "complete" });
    expect(links()).toEqual(["/worker/workers/w1", "/worker"]);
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
