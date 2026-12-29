import type { Country } from "@poc/ui/lib/countries";

import type { HolidaysData } from "../data/holidays.server";

/** The Working week `data` lists for `country`: none for one not listed. */
export async function listedWeek(data: HolidaysData, country: Country) {
  const listed = await data.listWorkingWeeks();
  return listed.find((each) => each.country === country);
}
