// @vitest-environment node
import { readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { denmark } from "./countries/dk.ts";
import { earlierTemplates } from "./earlier/index.ts";
import { countryTemplates, regionTemplates } from "./index.ts";
import {
  type CountryTemplate,
  templateCode,
  type TemplateSource,
} from "./template.ts";
import { readRecorded, versionProblems, withMissing } from "./versions.ts";

// A template's versions (ADR 0120): what each said is on record, so none
// changes without a new version, and each earlier one is still there to
// compare with.

// Denmark's, whatever version that's at.
const first: CountryTemplate = { ...denmark, version: 1 };
const second: CountryTemplate = {
  ...first,
  version: 2,
  lawAsOf: "2099-01-01",
};
const recorded = (...versions: CountryTemplate[]) => ({
  DK: withMissing({}, versions),
});

describe("the templates there are", () => {
  it("are each as recorded for their version, with every earlier one kept", () => {
    expect(
      versionProblems(
        [...countryTemplates, ...regionTemplates],
        earlierTemplates,
        readRecorded(),
      ),
    ).toEqual([]);
  });

  it("have every file in earlier/ in its index, named by its code and version", () => {
    const files = readdirSync(new URL("./earlier/", import.meta.url))
      .filter((file) => file !== "index.ts")
      .map((file) => file.replace(/\.ts$/, ""));

    expect(
      earlierTemplates
        .map((one) => `${templateCode(one).toLowerCase()}-${one.version}`)
        .sort(),
    ).toEqual(files.sort());
  });
});

describe("a template's versions", () => {
  it("are refused where it changed and its version didn't", () => {
    const changed = structuredClone(first);
    const { annual } = changed.setup.entries;
    if (annual === "none" || annual.counting.per !== "leaveYear") {
      throw new Error("Denmark counts Annual leave per Leave year");
    }
    annual.counting.allowance = 99;

    for (const one of [
      changed,
      { ...first, cannotHold: first.cannotHold.slice(1) },
      { ...first, lawAsOf: "2099-01-01" },
    ]) {
      expect(versionProblems([one], [], recorded(first))).toEqual([
        expect.stringMatching(/^DK version 1 isn’t what was recorded/),
      ]);
    }
  });

  it("take a new one with the one before kept as it was", () => {
    expect(versionProblems([second], [first], recorded(first, second))).toEqual(
      [],
    );
  });

  it("are refused with an earlier one missing, or changed as it was kept", () => {
    expect(versionProblems([second], [], recorded(first, second))).toEqual([
      expect.stringMatching(/^DK version 1 isn’t in earlier/),
    ]);
    expect(
      versionProblems(
        [second],
        [{ ...second, version: 1 }],
        recorded(first, second),
      ),
    ).toEqual([expect.stringMatching(/^DK version 1 isn’t what was recorded/)]);
  });

  it("are refused unrecorded, and where a record has one that isn't there", () => {
    expect(versionProblems([first], [], {})).toEqual([
      expect.stringMatching(/^DK version 1 isn’t recorded/),
    ]);
    expect(versionProblems([first], [], recorded(first, second))).toEqual([
      expect.stringMatching(/^DK version 2 is recorded but isn’t there/),
    ]);
  });

  it("are the same whatever order their settings are written in", () => {
    const reordered = Object.fromEntries(
      Object.entries(first).reverse(),
    ) as unknown as CountryTemplate;

    expect(versionProblems([reordered], [], recorded(first))).toEqual([]);
  });

  it("are the same once a source is checked again, but not once it's another", () => {
    const withSources = (change: Partial<TemplateSource>) => ({
      ...first,
      sources: first.sources.map((source) => ({ ...source, ...change })),
    });

    expect(
      versionProblems(
        [withSources({ checked: "2099-01-01" })],
        [],
        recorded(first),
      ),
    ).toEqual([]);
    expect(
      versionProblems(
        [withSources({ what: "Another law" })],
        [],
        recorded(first),
      ),
    ).toEqual([expect.stringMatching(/^DK version 1 isn’t what was recorded/)]);
  });

  it("are recorded once: recording again never replaces what's there", () => {
    const once = withMissing({}, [first]);

    expect(withMissing(once, [{ ...second, version: 1 }])).toEqual(once);
    expect(withMissing(once, [first, second])).toEqual({
      ...once,
      2: expect.any(String),
    });
  });
});
