import { type Seed, SYSTEM } from "@poc/db";
import type { Transaction } from "kysely";

import {
  changeFileRequest,
  lockFileRequest,
  openFileRequest,
} from "../app/data/file-request-status.server.ts";
import { ukDateOf } from "../app/lib/file-kinds.ts";
import type {
  AskRequest,
  FileRequestStatus,
} from "../app/lib/file-requests.ts";
import {
  seededAccounts,
  seededLegalEntities,
  seededPayrollProviders,
  seededWorkers,
} from "./seeded-copies.ts";
import type { DB } from "./types.ts";

const day = 24 * 60 * 60 * 1000;

interface SeededFileRequest {
  id: string;
  /** The names of the Legal Entity and Counterparty it's between. */
  about: string;
  counterparty: AskRequest["counterparty"];
  title: string;
  kinds: AskRequest["kinds"];
  /** How many days ago it was asked. */
  asked: number;
  /** How many days from now it's due: fewer than none for one gone by. */
  due: number | null;
  closedAs?: Exclude<FileRequestStatus, "open">;
}

/** One Open, one overdue, one Completed and one Cancelled. */
const seededFileRequests: SeededFileRequest[] = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9FR001",
    about: "Acme Construction Ltd",
    counterparty: {
      type: "account",
      id: seededAccounts.find(({ name }) => name === "Acme Construction")!.id,
    },
    title: "Hours and overtime for this month",
    kinds: ["payroll_input"],
    asked: 2,
    due: 7,
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9FR002",
    about: "Recipher Ltd",
    counterparty: {
      type: "worker",
      id: seededWorkers.find(({ name }) => name === "Callum Reid")!.id,
    },
    title: "Proof of identity and bank details",
    kinds: ["identity_document", "bank_details"],
    asked: 14,
    due: -3,
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9FR003",
    about: "Acme Construction Ltd",
    counterparty: {
      type: "payroll_provider",
      id: seededPayrollProviders.find(
        ({ name }) => name === "Northgate Payroll Services",
      )!.id,
    },
    title: "Results of last month’s payroll",
    kinds: ["payroll_result", "payslip"],
    asked: 30,
    due: -20,
    closedAs: "completed",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9FR004",
    about: "Acme Construction Ltd",
    counterparty: {
      type: "account",
      id: seededAccounts.find(({ name }) => name === "Acme Construction")!.id,
    },
    title: "Signed contract, asked for twice",
    kinds: ["contract"],
    asked: 10,
    due: null,
    closedAs: "cancelled",
  },
];

/**
 * Files' own File requests, each once, dated from the day it first runs, and
 * by System, as Files' seed knows no Operations team's members.
 */
export const seedFileRequests: Seed<DB> = async (db) => {
  const now = Date.now();
  for (const seeded of seededFileRequests) {
    const held = await db
      .selectFrom("fileRequests")
      .select("id")
      .where("id", "=", seeded.id)
      .executeTakeFirst();
    if (held) continue;
    const { id, about, counterparty, title, kinds, asked, due } = seeded;
    const askedAt = new Date(now - asked * day);
    const add = async (trx: Transaction<DB>) => {
      await openFileRequest(
        trx,
        SYSTEM,
        {
          legalEntityId: seededLegalEntities.find(
            ({ legalName }) => legalName === about,
          )!.id,
          counterparty,
          title,
          kinds,
          dueOn: due === null ? null : ukDateOf(new Date(now + due * day)),
        },
        { id, askedAt },
      );
      // Its Change is dated by the transaction, but it was asked before now.
      await trx
        .updateTable("history")
        .set({ at: askedAt })
        .where("recordId", "=", id)
        .execute();
      if (seeded.closedAs) {
        await changeFileRequest(
          trx,
          SYSTEM,
          (await lockFileRequest(trx, id))!,
          { status: seeded.closedAs, closedAt: new Date(now) },
        );
      }
    };
    // `runSeed` runs it in a transaction already.
    if (db.isTransaction) await add(db as Transaction<DB>);
    else await db.transaction().execute(add);
  }
};
