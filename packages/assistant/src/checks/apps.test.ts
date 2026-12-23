import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { readCommitted } from "./apps.ts";

// Every App's Tools as committed, read by path. An External agent reads them
// too, through the MCP gateway (ADR 0101), so their words suit any reader.

const committed = readCommitted(
  fileURLToPath(new URL("../../../..", import.meta.url)),
);

/** What only the Assistant's reader has: its name, or its card. */
const assistants = /[^.]*\b(?:assistant|cards?)\b[^.]*/gi;

describe.each(Object.entries(committed))(
  "%s's Tools",
  (_, { tools, examples }) => {
    it("mention neither the Assistant nor its card, in a name, a description or a schema", () => {
      expect(JSON.stringify(tools).match(assistants) ?? []).toEqual([]);
    });

    it("mention neither in an example's note", () => {
      const notes = Object.values(examples)
        .flatMap((byName) => Object.values(byName))
        .map((result) => (result as { note?: string }).note ?? "");
      expect(notes.join("\n").match(assistants) ?? []).toEqual([]);
    });
  },
);
