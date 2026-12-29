import { describe, expect, it } from "vitest";
import {
  headingAnchors,
  lintReadmeContent,
  lintRepoDocs,
  slugifyHeading,
} from "./lint-docs.ts";

describe("lintReadmeContent", () => {
  it("flags ticket references and release numbers in prose, ignoring code", () => {
    const md = [
      "See #333 and Time v5 for background.",
      "Inline `#456` and `Time v6` are fine.",
      "```ts",
      "// #789 in a fenced block is ignored",
      "```",
    ].join("\n");

    expect(lintReadmeContent("packages/x/README.md", md)).toEqual([
      expect.objectContaining({ line: 1, rule: "cite-the-adr" }),
    ]);
  });

  it("allows an explicit opt-out comment above a ticket reference", () => {
    const md = [
      "<!-- lint-docs-disable-next-line cite-the-adr: prototypes live only there -->",
      "The prototypes are in #333.",
    ].join("\n");

    expect(lintReadmeContent("packages/x/README.md", md)).toEqual([]);
  });

  it("flags future-work phrasing", () => {
    const md = [
      "So far it only lists Holidays.",
      "For now it skips retries.",
      "A future ticket adds filtering.",
      "Not yet approved stays pending.",
    ].join("\n");

    expect(
      lintReadmeContent("packages/x/README.md", md).map((f) => [
        f.line,
        f.rule,
      ]),
    ).toEqual([
      [1, "describe-whats-there"],
      [2, "describe-whats-there"],
      [3, "describe-whats-there"],
    ]);
  });

  it("flags straight quotes in prose while ignoring code spans and URLs", () => {
    const md = [
      'It\'s a "test" with straight quotes.',
      'It’s a “test” with `code\'s "quotes"` and [a link](foo.md).',
    ].join("\n");

    expect(lintReadmeContent("packages/x/README.md", md)).toEqual([
      expect.objectContaining({ line: 1, rule: "straight-quotes" }),
    ]);
  });

  it("flags READMEs that exceed the line limit", () => {
    const md = Array.from({ length: 12 }, (_, i) => `Line ${i}`).join("\n");
    expect(
      lintReadmeContent("packages/x/README.md", md, { maxLines: 10 }),
    ).toEqual([expect.objectContaining({ line: 1, rule: "readme-max-lines" })]);
  });
});

describe("headingAnchors", () => {
  it("slugifies headings and disambiguates duplicates", () => {
    const md = [
      "# Home’s credential",
      "## Setup",
      "```md",
      "## Ignored inside fence",
      "```",
      "## Setup",
    ].join("\n");

    expect(slugifyHeading("Home’s credential")).toBe("homes-credential");
    expect([...headingAnchors(md)]).toEqual([
      "homes-credential",
      "setup",
      "setup-1",
    ]);
  });
});

describe("lintRepoDocs", () => {
  it("passes on the repository’s READMEs and links", () => {
    expect(lintRepoDocs()).toEqual([]);
  });
});
