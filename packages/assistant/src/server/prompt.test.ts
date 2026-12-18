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

  it("says nothing of who may see an App", () => {
    expect(systemPrompt).not.toMatch(/administrator/i);
  });
});
