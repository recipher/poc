import { searchOf } from "@poc/ui/lib/search-string";

import type { SyncFailure, SyncReason } from "../sync/types";
import { keepListSearch } from "./search";

/**
 * The Sync page's search for `year`: the lists' search from `search`, but
 * a Country's Region, then `year=`, which picks the year and opens its row.
 */
export function syncSearch(search: string, year: number) {
  const params = new URLSearchParams(keepListSearch(search));
  params.delete("region");
  params.set("year", String(year));
  return searchOf(params);
}

/** What a run did to the Holidays, its four counts. */
export interface RunCounts {
  added: number;
  updated: number;
  dropped: number;
  kept: number;
}

/** "312 added, 45 updated, 12 dropped, 8 kept as changed by hand". */
export function countsText({ added, updated, dropped, kept }: RunCounts) {
  return `${added} added, ${updated} updated, ${dropped} dropped, ${kept} kept as changed by hand`;
}

/** Why a failed Country failed, in short: "unknown Region gb-xyz". */
export function failureText(failure: SyncFailure) {
  switch (failure.reason) {
    case "source":
      return "HolidayAPI error";
    case "unknown-region":
      return `unknown Region ${failure.region.toLowerCase()}`;
    case "save":
      return "couldn't save";
  }
}

/**
 * What HolidayAPI did to the last Sync, for the licence error: "HolidayAPI
 * refused our key".
 */
export function stoppedText(reason: "licence" | "key-refused") {
  switch (reason) {
    case "licence":
      return "HolidayAPI rejected our licence, or our quota ran out,";
    case "key-refused":
      return "HolidayAPI refused our key";
  }
}

/** Why a run failed, as a sentence. */
export function reasonText(reason: SyncReason) {
  switch (reason) {
    case "licence":
      return "HolidayAPI refused our licence, or our quota ran out.";
    case "key-refused":
      return "HolidayAPI refused our key.";
    case "other":
      return "Something went wrong.";
    case "stopped-responding":
      return "It stopped responding.";
  }
}
