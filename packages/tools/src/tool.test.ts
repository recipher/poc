import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  callTool,
  defineTool,
  DoFailed,
  invalidInput,
  listedTool,
  listTools,
  notFound,
  note,
  recordId,
  outOfDate,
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

/** The ids of the books `lend_book` has lent. */
const lent: string[] = [];
/** What `lend_book` did for each key it has done something for. */
const lentFor = new Map<string, { lent: boolean; isbn: string }>();

const lendBook = defineTool({
  name: "lend_book",
  description: "Lends a book.",
  kind: "acts",
  action: "Lend a book",
  input: z.object({ id: z.string() }),
  output: z.object({ lent: z.boolean() }),
  async propose({ id }, { books }: Shelf) {
    const book = books.find((each) => each.id === id);
    if (!book) return notFound("book");
    return {
      summary: `${book.title}, for two weeks`,
      fingerprint: `${book.id}:${book.title}`,
      // Not part of a proposal, so it never leaves the App.
      isbn: book.isbn,
    };
  },
  async done(key) {
    return lentFor.get(key);
  },
  async do({ id }, { books }: Shelf, key) {
    const book = books.find((each) => each.id === id);
    if (id === "2" && key === "refused") return refuse("It's being rebound.");
    lent.push(id);
    lentFor.set(key, { lent: true, isbn: book!.isbn });
    return { lent: true, isbn: book!.isbn };
  },
});

const tools = [findBooks, getBook, lendBook];
const shelf: Shelf = {
  books: [
    { id: "1", title: "Emma", isbn: "978-0" },
    { id: "2", title: "Persuasion", isbn: "978-1" },
  ],
};

beforeEach(() => {
  lent.length = 0;
});

describe("listing an App's Tools", () => {
  it.each([
    [{ holidays: true }, true],
    [{ carriesHolidays: true }, true],
    [{ holidays: true, carriesHolidays: false }, true],
    [{ holidays: false, carriesHolidays: true }, true],
    [{}, false],
  ] as const)("reads the Holidays mark from %j", (flags, carriesHolidays) => {
    const listing = {
      name: "get_book",
      description: "A book",
      input: { type: "object" },
    };
    expect(listedTool.parse({ ...listing, ...flags })).toEqual({
      ...listing,
      kind: "acts",
      carriesHolidays,
    });
  });

  it("gives each Tool's name, description, input as JSON Schema, whether it reads or acts, and whether it carries Holidays' data", () => {
    expect(listTools(tools)).toEqual({
      tools: [
        {
          name: "find_books",
          description: "Searches books by title.",
          kind: "reads",
          carriesHolidays: false,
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
          carriesHolidays: true,
          holidays: true,
          input: expect.objectContaining({ required: ["id"] }),
        }),
        expect.objectContaining({ name: "lend_book", kind: "acts" }),
      ],
    });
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
      kind: "no_such_tool",
    });
  });

  it("ignores a step for a Tool that reads", async () => {
    expect(
      await callTool(tools, "get_book", { id: "1" }, shelf, { step: "do" }),
    ).toEqual({ kind: "result", result: { title: "Emma" } });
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

describe("defining a Tool that acts", () => {
  it("needs a propose, a do and a done function", () => {
    const acting = {
      name: "return_book",
      description: "Takes a book back.",
      kind: "acts" as const,
      action: "Return a book",
      input: z.object({ id: z.string() }),
      output: z.object({ returned: z.boolean() }),
    };
    const propose = async () => ({ summary: "Emma", fingerprint: "1" });
    const act = async () => ({ returned: true });
    const done = async () => undefined;
    defineTool({ ...acting, propose, done, do: act });
    // @ts-expect-error -- with no do function
    defineTool({ ...acting, propose, done });
    // @ts-expect-error -- with no propose function
    defineTool({ ...acting, done, do: act });
    // @ts-expect-error -- with no way to tell what a key has done
    defineTool({ ...acting, propose, do: act });
    // @ts-expect-error -- a function that just runs isn't either
    defineTool({ ...acting, run: act });
  });
});

describe("running a Tool that acts", () => {
  it("is refused without a step, and does nothing", async () => {
    expect(await callTool(tools, "lend_book", { id: "1" }, shelf)).toEqual({
      kind: "refusal",
      refusal: {
        reason: "invalid_call",
        message: "This tool acts, so it can't be run without a step.",
      },
    });
    expect(lent).toEqual([]);
  });

  it("proposes, with its action, the App's summary and a fingerprint of it, and does nothing", async () => {
    expect(
      await callTool(tools, "lend_book", { id: "1" }, shelf, {
        step: "propose",
      }),
    ).toEqual({
      kind: "proposal",
      proposal: {
        action: "Lend a book",
        summary: "Emma, for two weeks",
        fingerprint: "1:Emma",
      },
    });
    expect(lent).toEqual([]);
  });

  it("passes on a refusal to propose", async () => {
    expect(
      await callTool(tools, "lend_book", { id: "9" }, shelf, {
        step: "propose",
      }),
    ).toMatchObject({ kind: "refusal", refusal: { reason: "not_found" } });
  });

  it("refuses input that doesn't fit before either step", async () => {
    for (const step of ["propose", "do"] as const) {
      expect(
        await callTool(tools, "lend_book", { id: 1 }, shelf, {
          step,
          key: "k0",
          fingerprint: "1:Emma",
        }),
      ).toMatchObject({
        kind: "refusal",
        refusal: { reason: "invalid_input" },
      });
    }
    expect(lent).toEqual([]);
  });

  const lend = (id: string, at: { key?: string; fingerprint?: string }) =>
    callTool(tools, "lend_book", { id }, shelf, { step: "do", ...at });

  it("does it at the do step, given a key and the fingerprint of what it would do, answering its result stripped to its declared output", async () => {
    expect(await lend("2", { key: "k1", fingerprint: "2:Persuasion" })).toEqual(
      { kind: "result", result: { lent: true } },
    );
    expect(lent).toEqual(["2"]);
  });

  it("does nothing at the do step without a key or without a fingerprint", async () => {
    for (const at of [{ key: "k2" }, { fingerprint: "2:Persuasion" }, {}]) {
      expect(await lend("2", at)).toMatchObject({
        kind: "refusal",
        refusal: { reason: "invalid_call" },
      });
    }
    expect(lent).toEqual([]);
  });

  it("does nothing where what it would do no longer has the fingerprint, and answers what it would do now", async () => {
    expect(await lend("2", { key: "k3", fingerprint: "2:Emma" })).toEqual({
      kind: "proposal",
      proposal: {
        action: "Lend a book",
        summary: "Persuasion, for two weeks",
        fingerprint: "2:Persuasion",
      },
    });
    expect(lent).toEqual([]);
  });

  it("passes on a refusal to propose afresh at the do step, and does nothing", async () => {
    expect(await lend("9", { key: "k4", fingerprint: "9:Gone" })).toMatchObject(
      { kind: "refusal", refusal: { reason: "not_found" } },
    );
    expect(lent).toEqual([]);
  });

  it("passes on do's own refusal", async () => {
    expect(
      await lend("2", { key: "refused", fingerprint: "2:Persuasion" }),
    ).toMatchObject({
      kind: "refusal",
      refusal: { message: "It's being rebound." },
    });
  });

  it("answers a repeated key what the first call did, and does nothing more, whatever it would do now", async () => {
    const first = await lend("1", { key: "k5", fingerprint: "1:Emma" });

    expect(await lend("1", { key: "k5", fingerprint: "1:Emma" })).toEqual(
      first,
    );
    // Even with a fingerprint that's since changed: it's already done.
    expect(await lend("1", { key: "k5", fingerprint: "stale" })).toEqual(first);
    expect(first).toEqual({ kind: "result", result: { lent: true } });
    expect(lent).toEqual(["1"]);
  });
});

describe("a call that repeats a key while the first is still being done", () => {
  /**
   * A Tool whose first call finishes at `finishFirst()`, which a test calls
   * from inside the half of the repeat it races.
   */
  const racing = (finishFirstDuring: "propose" | "do") => {
    let made: { lent: boolean } | undefined;
    const did: string[] = [];
    const tool = defineTool({
      name: "lend_book",
      description: "Lends a book.",
      kind: "acts",
      action: "Lend a book",
      input: z.object({ id: z.string(), now: z.string() }),
      output: z.object({ lent: z.boolean() }),
      // What it would do changes once the first call has lent the book.
      async propose({ now }) {
        if (finishFirstDuring === "propose") made = { lent: true };
        if (now === "on loan") return refuse("It's already on loan.");
        return { summary: "Emma", fingerprint: now };
      },
      async done() {
        return made;
      },
      async do(_input, _context: undefined, key) {
        made = { lent: true };
        did.push(key);
        return refuse("It's already on loan.");
      },
    });
    const repeat = (now: string) =>
      callTool([tool], "lend_book", { id: "1", now }, undefined, {
        step: "do",
        key: "k1",
        fingerprint: "free",
      });
    return { repeat, did };
  };
  const first = { kind: "result", result: { lent: true } };

  it("answers what the first did, not a refusal to propose what's now done", async () => {
    const { repeat, did } = racing("propose");
    expect(await repeat("on loan")).toEqual(first);
    expect(did).toEqual([]);
  });

  it("answers what the first did, not that what it would do has changed", async () => {
    const { repeat, did } = racing("propose");
    expect(await repeat("changed")).toEqual(first);
    expect(did).toEqual([]);
  });

  it("answers what the first did, not do's own refusal of what's now done", async () => {
    const { repeat } = racing("do");
    expect(await repeat("free")).toEqual(first);
  });
});

describe("a Tool that acts, once its do has begun", () => {
  const failing = (thrown: unknown) =>
    defineTool({
      name: "lend_book",
      description: "Lends a book.",
      kind: "acts",
      action: "Lend a book",
      input: z.object({}),
      output: z.object({ lent: z.boolean() }),
      async propose(_input, context: { failAt: "propose" | "do" }) {
        if (context.failAt === "propose") throw thrown;
        return { summary: "Emma", fingerprint: "1" };
      },
      async done() {
        return undefined;
      },
      async do() {
        throw thrown;
      },
    });
  const lost = new Error("the connection dropped");
  const call = (failAt: "propose" | "do") =>
    callTool(
      [failing(lost)],
      "lend_book",
      {},
      { failAt },
      { step: "do", key: "k1", fingerprint: "1" },
    );

  it("throws what do threw as a DoFailed, since it may have been done all the same", async () => {
    const thrown = await call("do").catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(DoFailed);
    expect((thrown as DoFailed).cause).toBe(lost);
  });

  it("throws what was thrown before do began as it is", async () => {
    expect(await call("propose").catch((error: unknown) => error)).toBe(lost);
  });
});

describe("a Tool whose do holds its own write to what was confirmed", () => {
  /**
   * A Tool whose shelf changes between the fresh look and the write: its
   * `do` works out what it's about to do where it writes, and does nothing
   * where that isn't what was confirmed.
   */
  const holding = () => {
    let title = "Emma";
    const lent: string[] = [];
    let made: { lent: boolean } | undefined;
    const tool = defineTool({
      name: "lend_book",
      description: "Lends a book.",
      kind: "acts",
      action: "Lend a book",
      input: z.object({}),
      output: z.object({ lent: z.boolean() }),
      async propose() {
        return { summary: title, fingerprint: title, link: "/library/loans" };
      },
      async done() {
        return made;
      },
      async do(_input, context: { changeTo?: string }, _key, confirmed) {
        // Changed by somebody else, after the fresh look.
        title = context.changeTo ?? title;
        if (title !== confirmed) {
          return outOfDate({ summary: title, fingerprint: title });
        }
        lent.push(title);
        made = { lent: true };
        return made;
      },
    });
    const call = (context: { changeTo?: string }) =>
      callTool([tool], "lend_book", {}, context, {
        step: "do",
        key: "k1",
        fingerprint: "Emma",
      });
    return { call, lent };
  };

  it("hands do the fingerprint the User confirmed", async () => {
    const { call, lent } = holding();
    expect(await call({})).toEqual({ kind: "result", result: { lent: true } });
    expect(lent).toEqual(["Emma"]);
  });

  it("answers what do says it would do now, as a proposal, where do found it out of date and did nothing", async () => {
    const { call, lent } = holding();
    expect(await call({ changeTo: "Persuasion" })).toEqual({
      kind: "proposal",
      proposal: {
        action: "Lend a book",
        summary: "Persuasion",
        fingerprint: "Persuasion",
      },
    });
    expect(lent).toEqual([]);
  });
});

describe("a proposal's link", () => {
  it("is passed on where the Tool gives one, for the User to check what was done", async () => {
    const tool = defineTool({
      name: "lend_book",
      description: "Lends a book.",
      kind: "acts",
      action: "Lend a book",
      input: z.object({}),
      output: z.object({}),
      async propose() {
        return { summary: "Emma", fingerprint: "1", link: "/library/loans" };
      },
      async done() {
        return undefined;
      },
      async do() {
        return {};
      },
    });
    expect(
      await callTool([tool], "lend_book", {}, undefined, { step: "propose" }),
    ).toEqual({
      kind: "proposal",
      proposal: {
        action: "Lend a book",
        summary: "Emma",
        fingerprint: "1",
        link: "/library/loans",
      },
    });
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
