import {
  accountPage,
  legalEntityPage,
  pageLink,
  payGroupPage,
  workerPage,
} from "@poc/chrome/record-pages";
import { defineTool, notFound, recordId } from "@poc/tools";
import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import { workerStatuses } from "../../db/values.ts";
import type { WorkerToolContext } from "./context.server.ts";
import { unknownCopy } from "../lib/copies.ts";
import { accountOf, idAndName } from "./worker-fields.ts";

/** A record named with the link to its page, for a User who may open it. */
const linked = idAndName.extend({ link: z.string().optional() });

/**
 * One Worker the User may view, as the Worker's page shows them
 * (`findWorkerAs`): no Notes or History, and never whether or why they're
 * Misassigned.
 */
export const getWorker = defineTool({
  name: "get_worker",
  description: [
    "One Worker by id: their role, status, location, Country, email, Start date, Service date, Leaving date, Account, Pay group with its Legal Entity, and Employer of record, with a link to their page, and to each of those the User can open.",
    "`id` is a Worker's id from find_workers, never a name.",
    "`employerOfRecord` is the Legal Entity that employs an EOR worker in place of their Account, and null for anyone else.",
    "`serviceDate` is the day their length of service counts from, where that's before `startDate`, and null for a Worker without one, whose service counts from `startDate`.",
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
    serviceDate: z.string().nullable(),
    leavingDate: z.string().nullable(),
    account: linked.nullable(),
    payGroup: linked.extend({ legalEntity: linked.nullable() }).nullable(),
    employerOfRecord: linked.nullable(),
    archived: z.boolean(),
    link: z.string(),
  }),
  async run({ id }, { workers, asker }: WorkerToolContext) {
    const worker = await workers.findWorkerAs(asker, id);
    if (!worker) return notFound("Worker");
    const account = accountOf(worker);
    const { payGroup, employerOfRecord, payGroupViewable } = worker;
    // A Legal Entity as the page names it, linked into Entities as there.
    const legalEntityOf = (legalEntity: { id: string; legalName: string }) => ({
      id: legalEntity.id,
      name: legalEntity.legalName,
      ...(payGroupViewable && {
        link: pageLink(legalEntityPage(legalEntity.id)),
      }),
    });
    return {
      ...worker,
      account: account && {
        ...account,
        ...(worker.accountViewable && {
          link: pageLink(accountPage(account.id)),
        }),
      },
      payGroup: worker.payGroupId
        ? {
            id: worker.payGroupId,
            name: payGroup?.name ?? unknownCopy.payGroup,
            ...(payGroupViewable && {
              link: pageLink(payGroupPage(worker.payGroupId)),
            }),
            legalEntity: payGroup?.legalEntity
              ? legalEntityOf(payGroup.legalEntity)
              : null,
          }
        : null,
      employerOfRecord: employerOfRecord && legalEntityOf(employerOfRecord),
      link: pageLink(workerPage(worker.id)),
    };
  },
});
