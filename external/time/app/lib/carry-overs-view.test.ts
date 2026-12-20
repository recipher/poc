import { describe, expect, it } from "vitest";

import {
  carryOverPageOf,
  type CarryOverRow,
  type CarryOverSource,
  comingYearEndsOf,
} from "./carry-overs-view.ts";

/** A row of `worker`'s, of `type`: paging reads only who it's of. */
const row = (worker: string, type = "Annual leave") =>
  ({
    worker: { id: worker, name: worker },
    entitlement: { type: { id: type, name: type } },
  }) as unknown as CarryOverRow;

/** Who each row on a page is of, and of what. */
const shown = (rows: CarryOverRow[]) =>
  rows.map(({ worker, entitlement }) => `${worker.id} ${entitlement.type.id}`);

describe("A page of the Carry-overs view", () => {
  const rows = [
    row("Anna"),
    row("Anna", "Time off in lieu"),
    row("Bram"),
    row("Cleo"),
    row("Cleo", "Time off in lieu"),
    row("Dara"),
    row("Eli"),
  ];

  it("holds `size` Workers' rows, never splitting a Worker's", () => {
    expect(carryOverPageOf(rows, 1, 2)).toEqual({
      rows: rows.slice(0, 3),
      page: 1,
      pages: 3,
    });
    expect(shown(carryOverPageOf(rows, 2, 2).rows)).toEqual([
      "Cleo Annual leave",
      "Cleo Time off in lieu",
      "Dara Annual leave",
    ]);
    expect(shown(carryOverPageOf(rows, 3, 2).rows)).toEqual([
      "Eli Annual leave",
    ]);
  });

  it("shows the last page for one past it, and the first for one before it", () => {
    expect(carryOverPageOf(rows, 9, 2).page).toBe(3);
    expect(carryOverPageOf(rows, 0, 2).page).toBe(1);
  });

  it("is one empty page when there are no rows", () => {
    expect(carryOverPageOf([], 2)).toEqual({ rows: [], page: 1, pages: 1 });
  });

  it("holds ten Workers to a page, as the Entitlements view does", () => {
    const many = Array.from({ length: 11 }, (_, index) => row(`W${index}`));
    expect(carryOverPageOf(many, 1)).toMatchObject({ pages: 2 });
    expect(shown(carryOverPageOf(many, 2).rows)).toEqual(["W10 Annual leave"]);
  });
});

describe("The Leave years ending in the next three months", () => {
  /** `worker`'s Entitlements, each Type's year ending on its day. */
  const source = (worker: string, ends: Record<string, string>) =>
    ({
      worker: { id: worker, name: worker },
      entitlements: Object.entries(ends).map(([type, lastDay]) => ({
        type: { id: type, name: type },
        unit: "days",
        forecast: { lastDay, left: 1 },
      })),
    }) as unknown as CarryOverSource;

  it("keeps each Worker's together, the Worker whose soonest ends first first", () => {
    const ending = comingYearEndsOf([
      source("Anna", { Annual: "2026-12-31", Lieu: "2026-11-30" }),
      source("Bram", { Annual: "2026-11-15" }),
      source("Cleo", { Annual: "2026-11-30" }),
    ]);
    expect(ending.map(({ worker, type }) => `${worker.id} ${type.id}`)).toEqual(
      ["Bram Annual", "Anna Lieu", "Anna Annual", "Cleo Annual"],
    );
  });
});
