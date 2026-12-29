import { regionsOf } from "@poc/ui/lib/regions";
import { describe, expect, it } from "vitest";

import { isIsoDate } from "../days.ts";
import {
  everyState,
  statesWithoutTemplate,
} from "./states-without-a-template.ts";
import { usStates } from "./us-states.ts";

// Every US state is accounted for (ADR 0120): it has a template, or it's listed
// as having none, with what that rests on.

describe("the US states", () => {
  it("each have a template or are listed without one, never both", () => {
    const accountedFor = [
      ...usStates.map(({ region }) => region),
      ...statesWithoutTemplate.map(({ region }) => region),
    ];

    expect(accountedFor.sort()).toEqual(
      regionsOf("US")
        .map(({ code }) => code)
        .sort(),
    );
  });

  it.each(statesWithoutTemplate.map((state) => [state.region, state] as const))(
    "%s, without one, has a source of its own, opened on a date",
    (_, { law, sources }) => {
      expect(law).not.toBe("");
      expect(sources.length).toBeGreaterThan(0);
      for (const { url, what, checked } of [...everyState, ...sources]) {
        expect(url).toMatch(/^https:\/\/\S+$/);
        expect(what.trim()).not.toBe("");
        expect(isIsoDate(checked), `${url} has a date checked`).toBe(true);
      }
    },
  );
});
