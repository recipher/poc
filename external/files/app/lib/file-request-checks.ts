import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

import { fileKinds } from "./file-kinds";
import type { FileRequestRefusal, Wanted } from "./file-requests";
import type { RecipientField } from "./recipient-checks";

export const wantedFields = ["kinds", "title", "due"] as const;
export type WantedField = (typeof wantedFields)[number];

/** What `file-requests.ts` would refuse in what a form wants. */
export const wantedErrors = ({
  kinds,
  title,
}: Record<string, string>): FieldErrors<WantedField> => ({
  ...(!kinds && { kinds: "Choose at least one File kind" }),
  ...(!title?.trim() && { title: "Enter a title" }),
});

export const wantedOf = ({
  kinds,
  title,
  due,
}: Record<string, string>): Wanted => ({
  title: title!,
  kinds: fileKinds.filter((kind) => kinds?.split(",").includes(kind)),
  dueOn: due || null,
});

const places: Partial<
  Record<FileRequestRefusal, WantedField | RecipientField>
> = {
  duePast: "due",
  legalEntityArchived: "legal-entity",
  teamArchived: "operations-team",
  notPayrollTeam: "operations-team",
  counterpartyArchived: "counterparty",
  notConnected: "counterparty",
  hasLegalEntity: "counterparty",
  nobodyToOpen: "counterparty",
};

/** The field a refusal is about, if it's one of those on the form. */
export const besideIn =
  <Field extends string>(shown: readonly Field[]) =>
  (failure: FileRequestRefusal): Field | undefined =>
    shown.find((field) => field === places[failure]);
