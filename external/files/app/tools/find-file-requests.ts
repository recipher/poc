import { defineTool, note, pageFields } from "@poc/tools";
import { z } from "zod";

import {
  type FileRequestStatus,
  fileRequestStatuses,
} from "../lib/file-requests.ts";
import { pageSize } from "../lib/list-page.ts";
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

const statuses = Object.keys(fileRequestStatuses) as FileRequestStatus[];

/**
 * Finds the File requests the User's own pages in Files show them: our
 * staff's, whatever their status, and the Open ones asked of a Counterparty
 * they're one of the people of (ADR 0117).
 */
export const findFileRequests = defineTool({
  name: "find_file_requests",
  description: [
    "Finds and counts File requests, each one asking a Counterparty (a Payroll provider, an Account or a Worker) to send one of our Operations teams some kinds of file, among those the User can see: the open ones first, then the soonest due. Use it for which files are still due, from whom and by when.",
    "`status` is `open` until our staff make it `completed` or `cancelled`. A Counterparty's own person sees only the open ones asked of it.",
    "`overdue` is whether it's open after its due date, `dueOn`, which is null where none was set.",
    "`answers` is how many Transfers have been sent in answer to it, leaving out any that was refused, recalled or erased. An open one may have some: our staff still have to check them and complete it, so never say it's complete.",
    neverGiven,
    `Returns at most ${pageSize} a page: \`total\` is the exact number that match. For files already sent, use files_find_transfers.`,
  ].join(" "),
  kind: "reads",
  input: z.object({
    ...sharedInput,
    status: z
      .enum([...statuses, "overdue"])
      .optional()
      .describe(
        "For those with this status only: `open` has the overdue ones too, and `overdue` has them alone.",
      ),
    fileKind: fileKind
      .optional()
      .describe("For those asking for this kind of file only."),
    dueFrom: date.describe("The first due date to include, as an ISO date."),
    dueTo: date.describe("The last due date to include, as an ISO date."),
  }),
  output: z.object({
    note,
    today,
    ...pageFields,
    fileRequests: z.array(
      z.object({
        link: z.string(),
        counterparty: z.string().describe("Who is asked."),
        legalEntity: z.string().nullable(),
        fileKinds: z.array(fileKind),
        status: z.enum(statuses),
        dueOn: z.string().nullable(),
        overdue: z.boolean(),
        answers: z.number(),
      }),
    ),
  }),
  async run({ fileKind: kind, ...asked }, { files }: FilesToolContext) {
    const { items, ...pages } = await files.findFileRequests({
      ...asked,
      kind,
    });
    return {
      today: todayInTheUk(),
      ...pages,
      fileRequests: items.map((found) => ({
        link: linkTo(found.href),
        counterparty: shortName(found.counterparty),
        legalEntity: shortName(found.legalEntity),
        fileKinds: found.kinds,
        status: found.status,
        dueOn: found.dueOn,
        overdue: found.overdue,
        answers: found.answers,
      })),
    };
  },
});
