/**
 * Who an `Email change refused` is told to, and what (ADR 0042): only
 * whoever asked for the Email change from a Worker or Account (the Event's
 * `by`), with why Settings couldn't start it, pointing to New Owner where
 * that's the fix. Worded here, in our code, so Novu's step only shows it.
 */

import { accountPage, workerPage } from "@poc/chrome/record-pages";
import type {
  EmailChangeRefusalReason,
  EmailChangeRefusedDetail,
  EmailChangeRefusedEvent,
} from "@poc/events";
import { subscriberId } from "@poc/notifications/server";

/** What `email-change-refused` carries in its payload's `data`. */
export interface EmailChangeRefusedData {
  /** The App the change was asked from: its slug. */
  app: EmailChangeRefusedDetail["record"]["kind"];
  /** The record's path in that App, starting with one `/`. */
  path: string;
  reason: EmailChangeRefusalReason;
}

/** The one Notification an `Email change refused` makes. */
export interface EmailChangeRefusedNotification {
  /** Whoever asked: their email, as a key (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: EmailChangeRefusedData;
}

/** Why it was refused, and what to do, as the body says it. */
function why(
  reason: EmailChangeRefusalReason,
  from: string,
  to: string,
): string {
  switch (reason) {
    case "malformed":
      return `${to} isn’t an email address, so nothing changed. Check it and ask again.`;
    case "inUse":
      return `Another User already has ${to}, so nothing changed. If ${to} is someone else taking over, choose New Owner.`;
    case "noUser":
      return `No User has ${from}, so nobody could confirm a change to ${to}, and nothing changed. To make ${to} the Owner, choose New Owner.`;
    case "ambiguous":
      return `More than one User has ${from}, so Pock couldn’t tell whose email to change, and nothing changed.`;
    case "neverSignedIn":
      return `${from} has never signed in, so couldn’t confirm a change to ${to}, and nothing changed. If ${from} was never right, choose New Owner.`;
  }
}

/** The record's page in its App. */
const pages = { account: accountPage, worker: workerPage };

/**
 * The Notification an `Email change refused` makes, to whoever asked,
 * opening the record they asked from, or none if they have no email.
 */
export function emailChangeRefusedNotification({
  detail,
}: EmailChangeRefusedEvent): EmailChangeRefusedNotification | undefined {
  const to = subscriberId(detail.by.email);
  if (!to) return undefined;
  const [from, asked] = [detail.oldEmail.trim(), detail.newEmail.trim()];
  return {
    to,
    subject: `${from}’s email wasn’t changed`,
    body: why(detail.reason, from, asked),
    data: {
      app: detail.record.kind,
      path: pages[detail.record.kind](detail.record.id).to,
      reason: detail.reason,
    },
  };
}
