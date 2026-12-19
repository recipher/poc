import { apps } from "@poc/chrome/apps";
import { describe, expect, it } from "vitest";

import { systemPrompt } from "./prompt.ts";

describe("the system prompt", () => {
  it("says in a line what records each of the Apps holds", () => {
    const lines = systemPrompt.split("\n");

    expect(apps).toHaveLength(10);
    for (const { label } of apps) {
      expect(lines).toContainEqual(
        expect.stringMatching(new RegExp(`^- ${label}: \\S.{20,}$`)),
      );
    }
  });

  it("says how many lookups a reply has, as the server holds it", () => {
    expect(systemPrompt.split("\n")).toContain(
      "- You have 10 lookups a reply. Ask for every lookup you need together, in one turn, rather than one at a time.",
    );
  });

  it("keeps a refusal, or an App not answering, to that App and that moment", () => {
    expect(systemPrompt.split("\n")).toContain(
      "- When an App refuses the User or doesn't answer, that is about that one App at that moment. Other Apps are unaffected: look things up in them as usual. On a later message, always try the lookup again: what the User may see can have changed, so never answer from the earlier refusal.",
    );
  });

  it("has a tool's link given as a Markdown link, its address never written out", () => {
    expect(systemPrompt.split("\n")).toContain(
      "- Give a link a tool returned as a Markdown link on the record's name, or on a short label such as the page's name, with the address copied exactly as the tool returned it, changing nothing in it. Never write an address out as text or in code formatting. Never build an address yourself from an id or a name: a record that no tool gave a link for gets none.",
    );
  });

  it("says nothing of who may see an App", () => {
    expect(systemPrompt).not.toMatch(/administrator/i);
  });
});
