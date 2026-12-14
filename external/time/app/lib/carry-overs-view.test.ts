import { describe, expect, it } from "vitest";

import { carryOverPageOf, type CarryOverRow } from "./carry-overs-view.ts";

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
