import { searchOf } from "@poc/ui/lib/search-string";

import type {
  RunCounts,
  StoppedReason,
  SyncFailure,
  SyncReason,
} from "../sync/types";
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

/** "312 added, 45 updated, 12 dropped, 8 kept as changed by hand". */
export function countsText({ added, updated, dropped, kept }: RunCounts) {
  return `${added} added, ${updated} updated, ${dropped} dropped, ${kept} kept as changed by hand`;
}

/** A year's Holidays in use, as a sentence: "2027 has 312 Holidays." */
export function holidaysText(year: number, holidays: number) {
  if (holidays === 0) return `${year} has no Holidays.`;
  return `${year} has ${holidays} ${holidays === 1 ? "Holiday" : "Holidays"}.`;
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
 * Why a run failed, as a clause: what HolidayAPI did, for the reasons it
 * stops a run, and an aside, if any, set off by commas.
 */
const reasons: Record<SyncReason, { text: string; aside?: string }> = {
  licence: {
    text: "HolidayAPI rejected our licence",
    aside: "or our quota ran out",
  },
  "key-refused": { text: "HolidayAPI refused our key" },
  other: { text: "Something went wrong" },
  "stopped-responding": { text: "It stopped responding" },
};

/**
 * What HolidayAPI did to the last Sync, for the licence error to go on
 * with: "HolidayAPI rejected our licence, or our quota ran out,".
 */
export function stoppedText(reason: StoppedReason) {
  const { text, aside } = reasons[reason];
  return aside ? `${text}, ${aside},` : text;
}

/** Why a run failed, as a sentence. */
export function reasonText(reason: SyncReason) {
  const { text, aside } = reasons[reason];
  return aside ? `${text}, ${aside}.` : `${text}.`;
}
