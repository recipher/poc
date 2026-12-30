// @vitest-environment node
import { expect, it } from "vitest";

import { windowOf } from "../arrivals.ts";
import { addDays } from "../days.ts";
import { unitedKingdom } from "./countries/gb.ts";

// The law counts its 11 weeks from the Sunday that starts the due week, and
// Time counts from the due date.
it("opens the United Kingdom's Maternity Window by 11 weeks before the due week, whichever day of it the baby is due", () => {
  const { maternity } = unitedKingdom.setup.entries;
  if (maternity === "none" || maternity.counting.per !== "arrival") {
    throw new Error("Not counted per Arrival");
  }
  const { window } = maternity.counting;
  const sunday = "2027-06-06";
  const opens = [0, 1, 2, 3, 4, 5, 6].map(
    (day) => windowOf(addDays(sunday, day), window).first,
  );
  expect(opens.filter((first) => first > addDays(sunday, -77))).toEqual([]);
});
