/**
 * Reply stream SSE events. Parsed with `fetch` + body reader instead of
 * `EventSource` because the reply route requires POST. `navigate` is never
 * persisted so no other tab moves; `links` lists replace the previous list.
 */

import type { Proposal, UnansweredApp } from "./index.ts";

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

export function encodeReplyEvent(event: ReplyEvent): string {
  const { type, ...data } = event;
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** SSE comment keep-alive so idle proxies don't close the stream. */
export const keepAlive = ": ping\n\n";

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
