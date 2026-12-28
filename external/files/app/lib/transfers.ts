// What a Transfer is made of (docs/glossary/files.md), and the limits on one
// (ADR 0112), for its pages, its send form and its data alike.
import { allowedFormatsText, formatOf } from "./file-formats.ts";
import type { FileKind } from "./file-kinds.ts";

/** The most files a Transfer holds. */
export const maxFiles = 20;

/** The most bytes a file holds: 100 MB. */
export const maxFileSize = 100 * 1024 * 1024;

/** The most characters a title, a message and a file's name hold. */
export const maxTitleLength = 200;
export const maxMessageLength = 5000;
export const maxFileNameLength = 255;

/** Each kind of Counterparty, by the name FGA gives its type. */
export const counterpartyTypes = {
  payroll_provider: "Payroll provider",
  account: "Account",
  worker: "Worker",
} as const;

export type CounterpartyType = keyof typeof counterpartyTypes;

/** Whether a file of this kind may go to that kind of Counterparty. */
export const maySend = (kind: FileKind, to: CounterpartyType): boolean =>
  // They usually cover many people's pay (ADR 0115).
  !(to === "worker" && (kind === "payroll_input" || kind === "payroll_result"));

/** Which Counterparty: its type, and its id in the App that keeps it. */
export interface CounterpartyRef {
  type: CounterpartyType;
  id: string;
}

export const transferStatuses = {
  checking: "Checking",
  available: "Available",
  refused: "Refused",
  recalled: "Recalled",
  expired: "Expired",
  erased: "Erased",
} as const;

export type TransferStatus = keyof typeof transferStatuses;

/** Where our staff send one, and the page of one. */
export const newTransferPath = "/transfers/new";
export const transferPath = (id: string) => `/transfers/${id}`;

/** Which side sent it: `out` is from our Operations team, `in` is to it. */
export type TransferDirection = "out" | "in";

/** A Transfer's two sides. */
export type TransferSide = "operations_team" | "counterparty";

/**
 * What the scanner has said of a file, each worse than the one before it.
 * `failed` is no answer: it asks for one more scan. `password` and
 * `unreadable` are files it can't look inside.
 */
export const scanResults = [
  "failed",
  "clean",
  "unreadable",
  "password",
  "infected",
] as const;

export type ScanResult = (typeof scanResults)[number];

/**
 * Why a file had its Transfer Refused, and what to say of it. The send form
 * says it too, of what it finds before uploading.
 */
export const fileRefusals = {
  infected: "It contains malware.",
  password:
    "It has a password, or is a PDF that limits printing or editing. Save it without that first.",
  mismatch:
    "It isn’t the kind of file its name says. Save it again in the right format: renaming it isn’t enough.",
  program:
    "It holds a program, a script or a file that can have macros. Take that out first.",
  unreadable:
    "We couldn’t look inside it. It may be damaged, so try saving it again.",
  unanswered: "We couldn’t check this file. Please send it again.",
} as const;

export type FileRefusal = keyof typeof fileRefusals;

/** `size` bytes, as a page shows it. */
export const sizeText = (size: number) =>
  size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;

/**
 * Why a file can't be sent, going by its name and size alone, or `undefined`
 * if it can. The send form asks before uploading it, and Files again before
 * it signs a link and on Send.
 */
export function fileProblem({
  name,
  size,
}: {
  name: string;
  size: number;
}): string | undefined {
  if (!formatOf(name)) {
    return `Files doesn’t take this format. Send ${allowedFormatsText}.`;
  }
  if (name.length > maxFileNameLength) return "Its name is too long.";
  if (size === 0) return "It’s empty.";
  if (size > maxFileSize) return "It’s over 100 MB.";
  return undefined;
}
