import { callTool, defineTool, listTools, refuse } from "@poc/tools";
import { z } from "zod";

import type { ModelTool, ModelToolCall, ModelToolResult } from "./model.ts";

/** A page `open_page` may open: its address, a Shell path, and its name. */
interface Page {
  address: string;
  name: string;
}

/** What `open_page` opens a reply's pages with. */
interface PageOpening {
  /**
   * What the page at `address` is called, for the status line: nothing for
   * an address that may not be opened (`pageName`).
   */
  nameOf(address: string): Promise<string | undefined>;
  /**
   * Asks the panel to open `page`: false, with nothing asked, where the
   * reply has opened one already.
   */
  open(page: Page): boolean;
}

/**
 * `open_page`, the Shell's own Tool, in the shape of an App's: it asks the
 * panel whose stream the reply is to open one page. It reads, so nothing is
 * confirmed. The server holds what it may open, whatever the model asks:
 * an address `PageOpening.nameOf` knows, and one page a reply. A refused
 * call sends the panel nothing and doesn't use the reply's one up.
 *
 * It's no App's: it isn't logged or stored as an App's tool calls are, and
 * a reply's Apps leave it out.
 */
const tool = defineTool({
  name: "open_page",
  description:
    'Opens a page of the product in the User\'s tab. Use it only when the User asks to be moved, in words such as "open", "go to" or "take me to", and never for "show me", "find" or a question: answer those with the link. It opens one page a reply.',
  kind: "reads",
  input: z.object({
    address: z
      .string()
      .describe(
        "The page's address: a link a tool returned in this conversation, copied exactly, or an App's root such as /worker.",
      ),
  }),
  output: z.object({ outcome: z.string() }),
  async run({ address }, opening: PageOpening) {
    const name = await opening.nameOf(address);
    if (name === undefined) {
      return refuse(
        "That address can't be opened. Only a link a tool returned in this conversation, copied exactly, or an App's root such as /worker can be. Nothing was opened.",
      );
    }
    if (!opening.open({ address, name })) {
      return refuse(
        "Only one page can be opened in a reply, and this reply has asked for one already. Give the link instead.",
      );
    }
    return {
      outcome:
        "The page was asked to open in the User's tab. Whether it opened isn't known: give its link in your reply too, and say only that it was asked to open.",
    };
  },
});

/** `open_page` as the model is offered it. */
export const openPageTool: ModelTool = (({ name, description, input }) => ({
  name,
  description,
  input,
}))(listTools([tool]).tools[0]);

/**
 * Runs a reply's calls to `open_page`, one at a time in the order they're
 * given, so that of several in one turn the first allowed is the one
 * opened: each comes to what the model is told of it.
 */
export function pageOpener(
  opening: PageOpening,
): (call: ModelToolCall) => Promise<ModelToolResult> {
  let earlier: Promise<unknown> = Promise.resolve();
  return (call) => {
    const told = earlier.then(async (): Promise<ModelToolResult> => {
      const called = await callTool([tool], tool.name, call.input, opening);
      if (called.kind === "no-such-tool") throw new Error("open_page is gone");
      return {
        id: call.id,
        content:
          called.kind === "result"
            ? { result: called.result }
            : { refusal: called.refusal },
      };
    });
    earlier = told.catch(() => {});
    return told;
  };
}
