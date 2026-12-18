import { defineTool, notFound } from "@poc/tools";
import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import { workerStatuses } from "../../db/values.ts";
import type { WorkerToolContext } from "./context.server.ts";
import {
  accountLink,
  accountOf,
  recordId,
  workerLink,
} from "./worker-fields.ts";

const named = z.object({ id: z.string(), name: z.string() });

/**
 * One Worker the User may view, as the Worker's page shows them
 * (`findWorkerAs`): no Notes or History, and never whether or why they're
 * Misassigned.
 */
export const getWorker = defineTool({
  name: "get_worker",
  description: [
    "One Worker by id: their role, status, location, Country, email, Start date, Leaving date, Account, Pay group with its Legal Entity, and Employer of record, with a link to their page.",
    "`id` is a Worker's id from find_workers, never a name.",
    "`employerOfRecord` is the Legal Entity that employs an EOR worker in place of their Account, and null for anyone else.",
    "`leavingDate` is null for a Worker who isn't leaving.",
    "A Worker's `status` is set by hand: never use it to say who is off or on leave.",
    "Their Notes and History aren't here: they're on the Worker's page, at `link`.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    id: recordId.describe("The Worker's id."),
  }),
  output: z.object({
    id: z.string(),
    name: z.string(),
    role: z.string(),
    status: z.enum(workerStatuses),
    location: z.string(),
    country: z.enum(countries),
    region: z.string().nullable(),
    email: z.string(),
    startDate: z.string(),
    leavingDate: z.string().nullable(),
    account: named.extend({ link: z.string().optional() }).nullable(),
    payGroup: named.extend({ legalEntity: named.nullable() }).nullable(),
    employerOfRecord: named.nullable(),
    archived: z.boolean(),
    link: z.string(),
  }),
  async run({ id }, { workers, asker }: WorkerToolContext) {
    const worker = await workers.findWorkerAs(asker, id);
    if (!worker) return notFound("Worker");
    const account = accountOf(worker);
    const { payGroup, employerOfRecord } = worker;
    return {
      ...worker,
      account: account && {
        ...account,
        ...(worker.accountViewable && { link: accountLink(account.id) }),
      },
      payGroup: worker.payGroupId
        ? {
            id: worker.payGroupId,
            name: payGroup?.name ?? "Unknown pay group",
            legalEntity: payGroup?.legalEntity
              ? {
                  id: payGroup.legalEntity.id,
                  name: payGroup.legalEntity.legalName,
                }
              : null,
          }
        : null,
      employerOfRecord: employerOfRecord && {
        id: employerOfRecord.id,
        name: employerOfRecord.legalName,
      },
      link: workerLink(worker.id),
    };
  },
});
