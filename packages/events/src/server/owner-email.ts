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

export interface OwnerEmailInput {
  record: { kind: (typeof emailChangeRecordKinds)[number]; id: string };
  current: string;
  submitted: string;
  samePerson: boolean;
  by: Author;
}

/**
 * ADR 0042: a new Owner's email is saved directly; for the same person, the
 * saved email stays as-is and `Email change requested` asks Settings to change
 * it (unless the email is unchanged after trimming and lowercasing).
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
