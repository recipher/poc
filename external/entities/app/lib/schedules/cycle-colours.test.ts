import { describe, expect, it } from "vitest";

import { cycleSwatchesOf } from "./cycle-colours";

describe("cycleSwatchesOf", () => {
  it("gives the Regular cycle the first swatch, then Supplementary cycles, then Off-cycles, each by creation", () => {
    const swatches = cycleSwatchesOf([
      { id: "bonus", kind: "off-cycle", createdAt: "2026-03-01" },
      { id: "commission", kind: "supplementary", createdAt: "2026-02-01" },
      { id: "quarterly", kind: "supplementary", createdAt: "2026-01-01" },
      { id: "regular", kind: "regular", createdAt: "2026-06-01" },
    ]);

    expect([...swatches]).toEqual([
      ["regular", "bg-category-1"],
      ["quarterly", "bg-category-2"],
      ["commission", "bg-category-3"],
      ["bonus", "bg-category-4"],
    ]);
  });

  it("starts the palette again past its last swatch", () => {
    const swatches = cycleSwatchesOf(
      ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({
        id,
        kind: "supplementary" as const,
        createdAt: "2026-01-01",
      })),
    );

    expect(swatches.get("f")).toBe("bg-category-6");
    expect(swatches.get("g")).toBe("bg-category-1");
  });
});
