import { describe, expect, it } from "vitest";

import { partyColours, tones } from "./calendar";
import { cycleSwatches, cycleSwatchesOf } from "./cycle-colours";

describe("cycleSwatchesOf", () => {
  it("gives the Regular cycle the first swatch, then Supplementary cycles, then Off-cycles, each by creation", () => {
    const swatches = cycleSwatchesOf([
      { id: "bonus", kind: "off-cycle", createdAt: "2026-03-01" },
      { id: "commission", kind: "supplementary", createdAt: "2026-02-01" },
      { id: "quarterly", kind: "supplementary", createdAt: "2026-01-01" },
      { id: "regular", kind: "regular", createdAt: "2026-06-01" },
    ]);

    expect([...swatches]).toEqual([
      ["regular", "bg-indigo-600"],
      ["quarterly", "bg-orange-500"],
      ["commission", "bg-lime-600"],
      ["bonus", "bg-yellow-800"],
    ]);
  });

  it("starts the palette again past its last swatch", () => {
    const swatches = cycleSwatchesOf(
      ["a", "b", "c", "d", "e", "f"].map((id) => ({
        id,
        kind: "supplementary" as const,
        createdAt: "2026-01-01",
      })),
    );

    expect(swatches.get("f")).toBe("bg-indigo-600");
  });

  it("shares no colour with a status, the moved-date blue or a Party", () => {
    const hues = (classes: string) =>
      [...classes.matchAll(/bg-([a-z]+)-\d+/g)].map(([, hue]) => hue);
    const taken = new Set([
      ...Object.values(tones).flatMap(({ chip, stripe }) =>
        hues(`${chip} ${stripe}`),
      ),
      ...Object.values(partyColours).flatMap(({ dot, soft }) =>
        hues(`${dot} ${soft}`),
      ),
      "sky",
    ]);

    for (const swatch of cycleSwatches) {
      expect(taken).not.toContain(hues(swatch)[0]);
    }
  });
});
