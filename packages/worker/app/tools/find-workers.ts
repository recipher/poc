import { shellPath } from "@poc/frame/shell";
import { defineTool, listSize, note } from "@poc/tools";
import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import { workerStatuses } from "../../db/values.ts";
import type { WorkerToolContext } from "./context.server.ts";

/** This App's slug in the Shell, for a Worker's link. */
const slug = "worker";

/**
 * Searches and counts the Workers the User may see, as Worker's list does:
 * by the same data functions and the same FGA list (ADR 0035), so it finds
 * no Worker the list wouldn't, and returns no more of one than its row
 * there shows.
 */
export const findWorkers = defineTool({
  name: "find_workers",
  description: [
    "Searches and counts Workers by name or role, among those the User can see.",
    "`total` is the exact number that match, however many rows are returned: use it to answer how many.",
    `Returns at most ${listSize} Workers a page, by name, each with its id and a link to its page.`,
    "A Worker's `status` is set by hand: never use it to say who is off or on leave.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    query: z
      .string()
      .trim()
      .max(200)
      .optional()
      .describe(
        "Text a Worker's name or role contains, ignoring case. Leave out for every Worker.",
      ),
    archived: z
      .boolean()
      .optional()
      .describe(
        "true for the Archived Workers only. Left out, Archived Workers are left out.",
      ),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("The page of matches, from 1."),
  }),
  output: z.object({
    note,
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    workers: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        role: z.string(),
        status: z.enum(workerStatuses),
        country: z.enum(countries),
        account: z.object({ id: z.string(), name: z.string() }).nullable(),
        archived: z.boolean(),
        link: z.string().optional(),
      }),
    ),
  }),
  async run(
    { query = "", archived = false, page = 1 },
    { workers, asker }: WorkerToolContext,
  ) {
    const visible = await workers.viewableWorkers(asker);
    const found = await workers.searchWorkers(query, {
      visible,
      archived,
      page,
      size: listSize,
    });
    return {
      total: found.total,
      page: found.page,
      pages: found.pages,
      workers: found.workers.map((worker) => ({
        ...worker,
        account: worker.accountId
          ? {
              id: worker.accountId,
              name: worker.account?.name ?? "Unknown account",
            }
          : null,
        // Every Worker found is one the User may view, so may open.
        link: shellPath(slug, {
          path: `/workers/${worker.id}`,
          search: "",
          hash: "",
        }),
      })),
    };
  },
});
