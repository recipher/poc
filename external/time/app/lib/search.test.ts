import { describe, expect, it } from "vitest";

import { keepTeamSearch, listSearchOf, searchFor } from "./search";

describe("Team's search in the address", () => {
  it("reads the switches as Home links to them, and as the filters write them", () => {
    for (const search of [
      "?decide=1&missing=1&hr=1",
      "?decide&missing&hr",
      "?decide=&missing=&hr=",
    ]) {
      expect(listSearchOf(search)).toMatchObject({
        decide: true,
        missing: true,
        hrTeam: true,
      });
    }
    expect(listSearchOf("?q=ana")).toMatchObject({
      decide: false,
      missing: false,
      hrTeam: false,
    });
  });

  it("reads the view, the Workers unless it names another", () => {
    expect(listSearchOf("").view).toBe("workers");
    expect(listSearchOf("?list=requests").view).toBe("requests");
    expect(listSearchOf("?list=off").view).toBe("off");
    expect(listSearchOf("?list=elsewhere").view).toBe("workers");
  });

  it("writes what it reads, and keeps it between Workers", () => {
    const search =
      "?q=ana&list=off&account=yours&decide&missing&archived&page=2";

    expect(searchFor(listSearchOf(search))).toBe(search);
    expect(keepTeamSearch(`${search}&timeoff=x`)).toBe(search);
  });
});
