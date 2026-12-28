// The Administrators' page of every Misdelivery, and the timeline of each
// that they download as evidence for a breach report (ADR 0115).
import type { Author } from "@poc/db";

import type { Misdelivery } from "../data/files.server.ts";
import { copiesStateOf, copiesStates } from "./copies.ts";
import { fileKindLabel } from "./file-kinds.ts";
import { mistakeReasons } from "./mistakes.ts";
import { counterpartyTypes, sizeText } from "./transfers.ts";
import { ukTimeText } from "./uk-time.ts";

export const misdeliveriesPath = "/misdeliveries";

/** Page `page` of the list, with the Misdelivery `open` opened, if any. */
export function misdeliveriesHref(page: number, open?: string): string {
  const search = new URLSearchParams();
  if (page > 1) search.set("page", String(page));
  if (open) search.set("id", open);
  return misdeliveriesPath + (search.size > 0 ? `?${search}` : "");
}

/** Files' own path for the timeline of the Misdelivery `id`: a file to save. */
export const timelinePath = (id: string) =>
  `${misdeliveriesPath}/${id}/timeline`;

/** Someone, as a timeline names them. */
export const personText = ({
  name,
  email,
}: {
  name: string | null;
  email: string;
}) => (name ? `${name} (${email})` : email);

/** Every way to start a new line. */
const newLine = /\r\n|[\n\v\f\r\u0085\u2028\u2029]/g;

// Someone outside chose the title, the file names and what notes say, so none
// of it may start a line that reads as one of Files' own.
const onOneLine = (text: string) => text.replace(newLine, " ");
const setIn = (text: string) => text.replace(newLine, "\n    ");

/**
 * `misdelivery` as the plain text file `asked`, an Administrator, downloads
 * at `at`: everything Files knows of it, but where each Download was asked
 * for from, which is kept for a year and mustn't outlast that in a report.
 */
export function timelineText(
  misdelivery: Misdelivery,
  asked: Author,
  at: Date,
): string {
  const { counterparty, operationsTeam, direction } = misdelivery;
  const theirs = `${counterparty.name}, ${counterpartyTypes[counterparty.type]}`;
  const ours = operationsTeam?.name ?? "No operations team";
  const [from, to] = direction === "out" ? [ours, theirs] : [theirs, ours];
  const section = (heading: string, lines: string[]) =>
    [heading, "-".repeat(heading.length), ...lines].join("\n");
  const noted = (label: string, note: string | null) =>
    note ? [`    ${label}: ${setIn(note)}`] : [];
  return `${[
    section("Misdelivery timeline", [
      `Downloaded from Files ${ukTimeText(at)} by ${personText(asked)}.`,
      "Every time is UK time. Names and emails are as they were at the time.",
    ]),
    section("The transfer", [
      `Id: ${misdelivery.id}`,
      `Title: ${onOneLine(misdelivery.title ?? "Erased")}`,
      `From: ${from}`,
      `To: ${to}`,
      `Legal entity: ${misdelivery.legalEntity?.name ?? "None"}`,
      `What was wrong: ${mistakeReasons[misdelivery.reason]}`,
      "Files:",
      ...misdelivery.files.map(
        ({ name, kind, size }) =>
          `  ${onOneLine(name ?? "Name erased")} (${fileKindLabel(kind)}, ${sizeText(size)})`,
      ),
    ]),
    section(
      "What happened",
      misdelivery.moments.flatMap(({ at, text, note }) => [
        `${ukTimeText(at)}  ${onOneLine(text)}`,
        ...noted("Note", note),
      ]),
    ),
    section(
      "Copies to be deleted",
      misdelivery.copies.length === 0
        ? [
            "Nobody downloaded it. Its title and file names could have been seen.",
          ]
        : misdelivery.copies.flatMap((holder) => [
            `${personText(holder.person)}: ${copiesStates[copiesStateOf(holder)]}`,
            ...noted("Their email now", holder.contact),
          ]),
    ),
    section(
      "Who could have opened it",
      misdelivery.openers.flatMap(({ at, when, receiving, sending }) => [
        `${when}, ${ukTimeText(at)}`,
        ...[
          { side: to, people: receiving },
          { side: from, people: sending },
        ].flatMap(({ side, people }) => [
          `  ${side}:`,
          ...(people.length === 0
            ? ["    Nobody"]
            : people.map((person) => `    ${personText(person)}`)),
        ]),
      ]),
    ),
  ].join("\n\n")}\n`;
}
