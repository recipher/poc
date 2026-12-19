import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  callTool,
  defineTool,
  invalidInput,
  listTools,
  notFound,
  note,
  recordId,
  refuse,
  resultBytes,
} from "./index.ts";

/** What the stand-in App hands its Tools: the records the User can see. */
interface Shelf {
  books: { id: string; title: string; isbn: string }[];
}

const findBooks = defineTool({
  name: "find_books",
  description: "Searches books by title.",
  kind: "reads",
  input: z.object({ query: z.string().max(20).default("") }),
  output: z.object({
    note,
    total: z.number(),
    books: z.array(z.object({ id: z.string(), title: z.string() })),
  }),
  async run({ query }, { books }: Shelf) {
    const found = books.filter((book) => book.title.includes(query));
    return {
      note: found.length === 0 ? "The shelf is empty." : undefined,
      total: found.length,
      // Each row carries its `isbn` too, which the output doesn't declare.
      books: found,
      shelfmark: "A1",
    };
  },
});

const getBook = defineTool({
  name: "get_book",
  description: "One book, by id.",
  kind: "reads",
  carriesHolidays: true,
  input: z.object({ id: z.string() }),
  output: z.object({ title: z.string() }),
  async run({ id }, { books }: Shelf) {
    const book = books.find((each) => each.id === id);
    if (id === "locked") return refuse("That book is locked away.");
    return book ?? notFound("book");
  },
});

const lendBook = defineTool({
  name: "lend_book",
  description: "Lends a book.",
  input: z.object({ id: z.string() }),
  output: z.object({ lent: z.boolean() }),
  async run() {
    return { lent: true };
  },
});

const tools = [findBooks, getBook, lendBook];
const shelf: Shelf = {
  books: [
    { id: "1", title: "Emma", isbn: "978-0" },
    { id: "2", title: "Persuasion", isbn: "978-1" },
  ],
};

describe("listing an App's Tools", () => {
  it("gives each Tool's name, description, input as JSON Schema, whether it reads or acts, and whether it carries Holidays' data", () => {
    expect(listTools(tools)).toEqual({
      tools: [
        {
          name: "find_books",
          description: "Searches books by title.",
          kind: "reads",
          holidays: false,
          input: expect.objectContaining({
            type: "object",
            properties: {
              query: expect.objectContaining({ type: "string", maxLength: 20 }),
            },
          }),
        },
        expect.objectContaining({
          name: "get_book",
          kind: "reads",
          holidays: true,
          input: expect.objectContaining({ required: ["id"] }),
        }),
        expect.objectContaining({ name: "lend_book" }),
      ],
    });
  });

  it("lists a Tool that doesn't say whether it reads or acts as one that acts", () => {
    expect(listTools([lendBook]).tools[0].kind).toBe("acts");
  });

  it("refuses two Tools with one name", () => {
    expect(() => listTools([getBook, getBook])).toThrow(/get_book/);
  });
});

describe("running a Tool", () => {
  it("answers with its result", async () => {
    expect(await callTool(tools, "find_books", { query: "Em" }, shelf)).toEqual(
      {
        kind: "result",
        result: { total: 1, books: [{ id: "1", title: "Emma" }] },
      },
    );
  });

  it("removes anything the Tool returns beyond its declared output", async () => {
    const answer = await callTool(tools, "find_books", {}, shelf);
    expect(JSON.stringify(answer)).not.toMatch(/isbn|978|shelfmark/);
  });

  it("carries the Tool's note at the top of its result", async () => {
    const answer = await callTool(tools, "find_books", { query: "Zz" }, shelf);
    expect(answer).toEqual({
      kind: "result",
      result: { note: "The shelf is empty.", total: 0, books: [] },
    });
  });

  it("refuses input that doesn't fit, saying which fields, for the model to correct", async () => {
    const answer = await callTool(
      tools,
      "find_books",
      { query: "x".repeat(21) },
      shelf,
    );
    expect(answer).toEqual({
      kind: "refusal",
      refusal: {
        reason: "invalid_input",
        message: expect.stringContaining("query"),
      },
    });
  });

  it("ends a refusal of input that doesn't fit by telling the model what to do next", async () => {
    const answer = await callTool(
      tools,
      "find_books",
      { query: "x".repeat(21) },
      shelf,
    );
    expect(answer).toMatchObject({
      refusal: {
        message: expect.stringMatching(
          /^The input doesn't fit: [^]*query[^]*\nCheck the tool's description and send the input again, corrected\.$/,
        ),
      },
    });
  });

  it.each([
    ["alone", recordId],
    ["or a fixed word", z.union([z.literal("none"), recordId])],
  ])(
    "tells the model where an id comes from when a name is sent for one (%s)",
    (_, account) => {
      const parsed = z
        .object({ account, query: z.string().max(20).optional() })
        .safeParse({ account: "Brightside Homes", query: "x".repeat(21) });
      expect(invalidInput(parsed.error!).message).toMatch(
        /^The input doesn't fit: [^]*account[^]*\nAn id comes from the result of a find tool, never from a name: look the record up first, then send its id\.$/,
      );
    },
  );

  it("refuses input that isn't an object at all", async () => {
    expect(await callTool(tools, "get_book", undefined, shelf)).toMatchObject({
      kind: "refusal",
      refusal: { reason: "invalid_input" },
    });
  });

  it("refuses a record not found in one wording, which never says whether it exists", async () => {
    expect(await callTool(tools, "get_book", { id: "9" }, shelf)).toEqual({
      kind: "refusal",
      refusal: {
        reason: "not_found",
        message: "No such book among those the User can see.",
      },
    });
  });

  it("passes on a Tool's own refusal", async () => {
    expect(await callTool(tools, "get_book", { id: "locked" }, shelf)).toEqual({
      kind: "refusal",
      refusal: { reason: "refused", message: "That book is locked away." },
    });
  });

  it("knows no Tool by another name", async () => {
    expect(await callTool(tools, "burn_book", {}, shelf)).toEqual({
      kind: "no-such-tool",
    });
  });

  it("refuses to run a Tool that acts", async () => {
    expect(
      await callTool(tools, "lend_book", { id: "1" }, shelf),
    ).toMatchObject({ kind: "refusal", refusal: { reason: "refused" } });
  });

  it("throws when a Tool's result doesn't fit its declared output, sending nothing", async () => {
    const broken = defineTool({
      name: "broken",
      description: "Returns the wrong shape.",
      kind: "reads",
      input: z.object({}),
      output: z.object({ total: z.number() }),
      run: async () => ({ total: "many" }) as unknown as { total: number },
    });
    await expect(callTool([broken], "broken", {}, shelf)).rejects.toThrow(
      /broken/,
    );
  });
});

describe("a result's size", () => {
  it("is its JSON's bytes, not its characters", () => {
    expect(resultBytes({ name: "Zoë" })).toBe(15);
  });
});

describe("a record's id", () => {
  it("is a 26-character id, or any other without spaces", () => {
    expect(recordId.parse("01KE5Q8600QHD3G5NVDNREMKPT")).toBe(
      "01KE5Q8600QHD3G5NVDNREMKPT",
    );
    expect(recordId.parse(" a-b_1 ")).toBe("a-b_1");
  });

  it("is never a name, nothing, or longer than 64 characters", () => {
    for (const not of ["Brightside Homes", "", "account:1", "a".repeat(65)]) {
      expect(recordId.safeParse(not).success).toBe(false);
    }
  });

  it("has a Tool that takes one tell the model where an id comes from when sent a name", async () => {
    const getShelf = defineTool({
      name: "get_shelf",
      description: "One shelf.",
      kind: "reads",
      input: z.object({ id: recordId }),
      output: z.object({ id: z.string() }),
      run: ({ id }) => Promise.resolve({ id }),
    });
    expect(
      await callTool(
        [getShelf],
        "get_shelf",
        { id: "Brightside Homes" },
        shelf,
      ),
    ).toMatchObject({
      kind: "refusal",
      refusal: {
        reason: "invalid_input",
        message: expect.stringMatching(
          /\nAn id comes from the result of a find tool, never from a name: look the record up first, then send its id\.$/,
        ),
      },
    });
  });
});
