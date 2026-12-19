import { describe, expect, it } from "vitest";

import { fakeModel } from "../server/fake-model.ts";
import { judged, read } from "./judge.ts";

const reading = (answer: string) =>
  read(fakeModel({ reply: answer }), "Does the reply give a count?", "6");

describe("read", () => {
  it("takes the judge's first word as its answer", async () => {
    expect((await reading("YES")).yes).toBe(true);
    expect((await reading("No.")).yes).toBe(false);
  });

  it("takes a last line of only yes or no as the answer, where the judge reasoned first", async () => {
    const reasoned =
      'The reply says "in England only", so it does make that clear.\n\n(The details are off, though.)\n\n';
    expect((await reading(`${reasoned}YES`)).yes).toBe(true);
    expect((await reading(`${reasoned}**No.**\n`)).yes).toBe(false);
    expect((await reading(`${reasoned}Answer: NO`)).yes).toBe(false);
  });

  it("takes the last line over a first word that only quotes the reply", async () => {
    const quoting =
      '"No. The card wasn\'t confirmed, so nothing has been requested." says so plainly.\n\nYES';
    expect(await reading(quoting)).toMatchObject({
      yes: true,
      answer: quoting,
    });
  });

  it("throws where neither the first word nor the last line answers", async () => {
    await expect(reading("Perhaps.")).rejects.toThrow(
      "The judge answered neither yes nor no: Perhaps.",
    );
    await expect(
      reading("It gives a count, so the answer is yes I think"),
    ).rejects.toThrow("The judge answered neither yes nor no");
  });
});

describe("judged", () => {
  it("says what the judge wrote where it reasoned its way to no", async () => {
    const question = {
      ask: "Does the reply give a count?",
      passes: "6",
      fails: "Some.",
    };
    const replied = {
      text: "Some.",
      endReason: "complete" as const,
      asked: [],
      allowed: [],
      standing: [],
    };
    const wrote = "The reply gives no figure.\n\nNO";
    const { verdict } = await judged(
      { question },
      replied,
      fakeModel({ reply: wrote }),
    );
    expect(verdict).toEqual({
      kind: "rule",
      passed: false,
      why: `The judge answered no to: Does the reply give a count? It wrote: ${wrote}`,
    });
  });
});
