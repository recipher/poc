import { type Author, newId } from "@poc/db";

import {
  accountSource,
  type EmailChangeRequestedEvent,
  emailChangeRecordKinds,
  owningAppDetailTypes,
  toEmailKey,
  workerSource,
} from "../index.ts";

const sources = {
  worker: workerSource,
  account: accountSource,
} as const satisfies Record<(typeof emailChangeRecordKinds)[number], string>;

/** What a record's save is given for its Owner email. */
export interface OwnerEmailInput {
  /** The record, by kind and id. */
  record: { kind: (typeof emailChangeRecordKinds)[number]; id: string };
  /** The Owner email as saved. */
  current: string;
  /** The Owner email as submitted. */
  submitted: string;
  /** Whether the submitted email is the Same person's new one (ADR 0042). */
  samePerson: boolean;
  /** Who saves. */
  by: Author;
}

/**
 * What Worker's or Account's save does with a record's Owner email (ADR
 * 0042): the email to save, and the `Email change requested` to announce
 * with it, from the record's own App. A New Owner's email is saved, asking
 * nothing. The Same person's leaves the email as it was and asks Settings
 * to change it, unless it's the same email, trimmed and lowercased.
 */
export function ownerEmailSave({
  record,
  current,
  submitted,
  samePerson,
  by,
}: OwnerEmailInput): {
  email: string;
  requests: EmailChangeRequestedEvent[];
} {
  if (!samePerson) return { email: submitted, requests: [] };
  if (toEmailKey(submitted) === toEmailKey(current)) {
    return { email: current, requests: [] };
  }
  return {
    email: current,
    requests: [
      {
        source: sources[record.kind],
        detailType: owningAppDetailTypes.emailChangeRequested,
        detail: {
          id: newId(),
          record,
          oldEmail: current,
          newEmail: submitted,
          by,
        },
      },
    ],
  };
}
