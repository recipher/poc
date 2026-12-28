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
const status = z.enum(Object.keys(transferStatuses) as TransferStatus[]);

/** Why the User can't download one, as the Tool says it. */
const whyNot = {
  reported: "reported",
  noOverseasBasis: "no_overseas_basis",
  unavailable: "not_available",
  notPermitted: "not_on_either_side",
} as const satisfies Record<DownloadRefusal, string>;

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
    "`status` is `checking` (being scanned just after it was sent, for some minutes), `available`, or how it ended: `refused` (a file failed the checks), `recalled` (its sender took it back), `expired` or `erased`.",
    "`collectedAt` is when the side it was sent to first downloaded any of it, and null if they haven't.",
    "`canDownload` is whether this User can download it now. If not, `whyNot` is `reported` (someone it was sent to said it isn't for them, so they can't download it until its sender answers), `no_overseas_basis` (the Payroll provider it was sent to is outside the UK, with no Overseas basis on record in force, so it can't download it until there is one), `not_available` (it's still being checked or has ended) or `not_on_either_side` (only the two sides can, whoever else sees it). An `available` one may still be `reported` or `no_overseas_basis`: say so, never just that it's available.",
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
        operationsTeam: z
          .string()
          .nullable()
          .describe("Our side of it, or null until it's given to a team."),
        counterparty: z.string().describe("The other side."),
        legalEntity: z.string().nullable(),
        status,
        fileCount: z.number(),
        fileKinds: z.array(fileKind),
        sentAt: z.string(),
        expiresOn: z.string().describe("The last day it can be downloaded."),
        collectedAt: z.string().nullable(),
        canDownload: z.boolean(),
        whyNot: z.enum(Object.values(whyNot)).nullable(),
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
        operationsTeam: shortName(found.operationsTeam),
        counterparty: shortName(found.counterparty),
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
