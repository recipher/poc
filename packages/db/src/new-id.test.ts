import { describe, expect, it } from "vitest";

import { newId } from "./new-id.ts";

describe("newId", () => {
  it("mints a ULID, as the id columns' checks require", () => {
    expect(newId()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it("mints a different id each time, sorting in the order they were minted", () => {
    const ids = Array.from({ length: 100 }, () => newId());

    expect(new Set(ids).size).toBe(100);
    expect([...ids].sort()).toEqual(ids);
  });
});
