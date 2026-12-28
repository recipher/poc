import { defineTool, note, pageFields } from "@poc/tools";
import { z } from "zod";

import type { DownloadRefusal } from "../lib/downloads.ts";
import { pageSize } from "../lib/list-page.ts";
import { type TransferStatus, transferStatuses } from "../lib/transfers.ts";
import type { FilesToolContext } from "./context.server.ts";
import {
  date,
  fileKind,
  linkTo,
  neverGiven,
  sharedInput,
  shortName,
  today,
  todayInTheUk,
} from "./fields.ts";

const direction = z.enum(["received", "sent"]);
const side = z.string().nullable();
const status = z.enum(Object.keys(transferStatuses) as TransferStatus[]);

/**
 * Why the User can't download one, in words a reply can use: given a code, a
 * model sometimes shows it to the User.
 */
const whyNot: Record<DownloadRefusal, string> = {
  reported:
    "Someone it was sent to said it isn't for them, so that side can't download it until its sender answers.",
  noOverseasBasis:
    "The Payroll provider it was sent to is outside the UK, with no Overseas basis on record in force, so it can't download it until there is one.",
  unavailable: "It's still being checked, or has ended, as its status says.",
  notPermitted:
    "Only the two sides can download it, and the User is on neither.",
};

/**
 * Finds the Transfers the User's own pages in Files show them, whichever side
 * of one they're on, by the same rules (ADR 0117): that something was sent,
 * when, and whether it can be downloaded, and never what was in it. It never
 * says that one is a Misdelivery.
 */
export const findTransfers = defineTool({
  name: "find_transfers",
  description: [
    "Finds and counts Transfers, each one sending of files between one of our Operations teams and a Counterparty (a Payroll provider, an Account or a Worker), among those the User can see, newest first. Use it for whether files have arrived, were sent or were collected.",
    "`received` and `sent` are from the User's own side: for one of our staff that's our Operations teams, and for a Counterparty's own person it's that Counterparty.",
    "`from` is the side that sent it and `to` the side it was sent to, so go by them for who sent what to whom. Either is null when it's one of our Operations teams and none has been given it yet.",
    "`status` is `checking` (being scanned just after it was sent, for some minutes), `available`, or how it ended: `refused` (a file failed the checks), `recalled` (its sender took it back), `expired` or `erased`.",
    "`collectedAt` is when the side it was sent to first downloaded any of it, and null if they haven't.",
    "`canDownload` is whether this User can download it now, and `whyNot` says why if they can't. That can be so of an `available` one too: give the reason, never just that it's available.",
    neverGiven,
    "`legalEntity` is null where it has none or the User is no longer shown it, as a Counterparty isn't for what it was sent once that has ended: never say it had none, and don't filter by it to find those.",
    `Returns at most ${pageSize} a page: \`total\` is the exact number that match. For files somebody still has to send, use files_find_file_requests.`,
  ].join(" "),
  kind: "reads",
  input: z.object({
    ...sharedInput,
    direction: direction
      .optional()
      .describe(
        "`received` for those the User's side was sent, or `sent` for those it sent.",
      ),
    status: status.optional().describe("For those with this status only."),
    fileKind: fileKind
      .optional()
      .describe("For those with a file of this kind only."),
    sentFrom: date.describe("The first day it was sent, as an ISO date."),
    sentTo: date.describe("The last day it was sent, as an ISO date."),
    expiresFrom: date.describe(
      "The first `expiresOn` to include, as an ISO date.",
    ),
    expiresTo: date.describe(
      "The last `expiresOn` to include, as an ISO date. For what's about to expire, give `status: available` with it.",
    ),
  }),
  output: z.object({
    note,
    today,
    ...pageFields,
    transfers: z.array(
      z.object({
        link: z.string(),
        direction,
        from: side.describe("The side that sent it."),
        to: side.describe("The side it was sent to."),
        legalEntity: z.string().nullable(),
        status,
        fileCount: z.number(),
        fileKinds: z.array(fileKind),
        sentAt: z.string(),
        expiresOn: z.string().describe("The last day it can be downloaded."),
        collectedAt: z.string().nullable(),
        canDownload: z.boolean(),
        whyNot: z.string().nullable(),
      }),
    ),
  }),
  async run({ fileKind: kind, ...asked }, { files }: FilesToolContext) {
    const { items, ...pages } = await files.findTransfers({ ...asked, kind });
    return {
      today: todayInTheUk(),
      ...pages,
      transfers: items.map((found) => ({
        link: linkTo(found.href),
        direction: found.direction,
        from: shortName(found.from),
        to: shortName(found.to),
        legalEntity: shortName(found.legalEntity),
        status: found.status,
        fileCount: found.files,
        fileKinds: found.kinds,
        sentAt: found.sentAt.toISOString(),
        expiresOn: found.expiresOn,
        collectedAt: found.collectedAt?.toISOString() ?? null,
        canDownload: found.refusal === null,
        whyNot: found.refusal && whyNot[found.refusal],
      })),
    };
  },
});
