/**
 * The reply stream's server-sent events, encoded by the reply route and
 * parsed by the panel, which reads them with `fetch` and a body reader
 * rather than `EventSource` (it must POST).
 *
 * - `conversation`: first, the Conversation replying, with its title.
 * - `lookup`: the Assistant is looking things up in these Apps, by slug:
 *   each time a turn's tool calls start. Nothing of what it asks or finds.
 * - `links`: the addresses the Conversation's replies may show as links
 *   (`server/links.ts`): after `conversation`, and again whenever a turn's
 *   tool calls add to them. Each list replaces the last.
 * - `navigate`: the page at `address`, a Shell path, was asked to open
 *   (`open_page`, in `server/open-page.ts`), with the `name` the status line
 *   gives it. The panel whose stream this is follows it as it would a
 *   clicked link. It's never saved, so no other tab moves.
 * - `proposal`: the reply has made a Proposal, for its card: nothing has
 *   been done.
 * - `text`: a delta of the reply's text.
 * - `end`: last, with the end reason, the Apps that answered the reply's
 *   tool calls, if any did, those that didn't answer, if any, and `cutOff`
 *   if it ran out of length.
 *
 * A keep-alive is an SSE comment, which the parser skips.
 */

import type { Proposal, UnansweredApp } from "./index.ts";

/** How a reply ended, as saved with it and sent in the stream's `end`. */
export type EndReason = "complete" | "stopped" | "failed" | "timed out";

export type ReplyEvent =
  | { type: "conversation"; id: string; title: string }
  | { type: "lookup"; apps: string[] }
  | { type: "links"; links: string[] }
  | { type: "navigate"; address: string; name: string }
  | { type: "proposal"; proposal: Proposal }
  | { type: "text"; text: string }
  | {
      type: "end";
      reason: EndReason;
      apps?: string[];
      unanswered?: UnansweredApp[];
      cutOff?: true;
    };

/** One event as SSE: its type as the event name, the rest as JSON data. */
export function encodeReplyEvent(event: ReplyEvent): string {
  const { type, ...data } = event;
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** A keep-alive, an SSE comment, so idle proxies don't close the stream. */
export const keepAlive = ": ping\n\n";

/**
 * The events in a stream of SSE, as they arrive: chunks may split an event
 * anywhere. Comments, unknown events and malformed data are skipped.
 */
export async function* parseReplyEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<ReplyEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const event = parseEvent(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (event) yield event;
        end = buffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
}

const types = new Set<string>([
  "conversation",
  "lookup",
  "links",
  "navigate",
  "proposal",
  "text",
  "end",
]);

function parseEvent(block: string): ReplyEvent | undefined {
  let type: string | undefined;
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event: ")) type = line.slice(7);
    else if (line.startsWith("data: ")) data += line.slice(6);
  }
  if (!type || !types.has(type)) return undefined;
  try {
    return { ...JSON.parse(data), type } as ReplyEvent;
  } catch {
    return undefined;
  }
}
