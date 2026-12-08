/**
 * Who a `Sync finished` Event is told to, and what: only the Administrator
 * who started the Sync (the Event's `by`), never an Owner, with the counts,
 * or why it stopped and how far it got. Worded here, in our code, so Novu's
 * step only shows it.
 */

import type {
  HolidaysEvent,
  SyncFailureReason,
  SyncFinishedDetail,
} from "@poc/events";
import { subscriberId } from "@poc/notifications/server";

/** What `holidays-sync-finished` carries in its payload's `data`. */
export interface SyncNotificationData {
  app: "holidays";
  /** The Sync page for the Sync's year, in Holidays. */
  path: string;
  year: number;
  outcome: SyncFinishedDetail["outcome"];
}

/** The one Notification a `Sync finished` makes. */
export interface SyncNotification {
  /** The Administrator who started it: their email, as a key (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: SyncNotificationData;
}

/** Why a failed Sync stopped, as the body's end says it. */
const reasons: Record<SyncFailureReason, string> = {
  licence: "HolidayAPI refused our licence",
  "key-refused": "our key was refused",
  other: "something went wrong",
};

/** "312 added, 45 updated and 12 dropped; 8 kept as changed by hand." */
function counts({
  added,
  updated,
  dropped,
  kept,
}: SyncFinishedDetail["counts"]) {
  return `${added} added, ${updated} updated and ${dropped} dropped; ${kept} kept as changed by hand.`;
}

/** The subject and body for a Sync's outcome. */
function worded({
  year,
  outcome,
  counts: held,
  countries,
  reason,
}: SyncFinishedDetail) {
  switch (outcome) {
    case "finished":
      return { subject: `${year}'s Holidays Synced`, body: counts(held) };
    case "finished-with-failures": {
      const failed =
        countries.failed === 1 ? "1 Country" : `${countries.failed} Countries`;
      return {
        subject: `${year}'s Sync finished with failures`,
        body: `${counts(held)} ${failed} failed.`,
      };
    }
    case "failed":
      return {
        subject: `${year}'s Sync failed`,
        body: `It stopped after ${countries.done} of ${countries.total} Countries: ${reasons[reason ?? "other"]}.`,
      };
  }
}

/**
 * The Notification a `Sync finished` makes, to the Administrator who
 * started the Sync, or none if they have no email (System, say).
 */
export function syncNotification({
  detail,
}: HolidaysEvent): SyncNotification | undefined {
  const to = subscriberId(detail.by.email);
  if (!to || detail.by.id === "system") return undefined;
  return {
    to,
    ...worded(detail),
    data: {
      app: "holidays",
      path: `/sync?year=${detail.year}`,
      year: detail.year,
      outcome: detail.outcome,
    },
  };
}
