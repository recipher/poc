import { newId, SYSTEM } from "@poc/db";
import type { WorkerDetailType, WorkerRecord } from "@poc/events";
import { fireEvent, screen, within } from "@testing-library/react";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { payDateStructureColumnsOf } from "../data/pay-groups.server";
import { receive } from "../data/receive.server";
import { recipherPayroll } from "./payroll-providers";

// Legal Entities, Pay groups and Entities' Copy of Workers (ADR 0064), for
// the Workers tab's tests and an Employer of record's.

/** Seeded Accounts, in Entities' Copy of Accounts. */
export const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
export const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/**
 * Helpers writing to `db`, as the App does, and to `owner`, the test
 * database's owner, for rows only a seed or a migration writes.
 */
export function workerFixtures(db: Kysely<DB>, owner: Kysely<DB>) {
  /**
   * Adds a Legal Entity with no Pay group, Internal unless it belongs to
   * `accountId`, returning its id.
   */
  async function addLegalEntity(accountId: string | null = null) {
    const id = newId();
    await owner
      .insertInto("legalEntities")
      .values({
        id,
        legalName: `Payroll ${id} Ltd`,
        country: "GB",
        registrationNumber: null,
        accountId,
        payrollProviderId: recipherPayroll,
        archived: false,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    return id;
  }

  /** Gives the Legal Entity `legalEntityId` a Monthly Pay group, returning its id. */
  async function addPayGroup(
    legalEntityId: string,
    name: string,
    archived = false,
  ) {
    const id = newId();
    await owner
      .insertInto("payGroups")
      .values({
        id,
        legalEntityId,
        name,
        ...payDateStructureColumnsOf({
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "last-day" },
        }),
        archived,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    return id;
  }

  /** The Workers Entities' Copy has heard of, as Worker last sent them. */
  const heard = new Map<string, WorkerRecord>();

  /** Receives a Worker Event, `detailType`, for `worker`. */
  async function send(detailType: WorkerDetailType, worker: WorkerRecord) {
    heard.set(worker.id, worker);
    await receive(db, {
      source: "poc.worker",
      detailType,
      detail: { id: newId(), by, worker },
    });
  }

  /**
   * Puts a Worker in Entities' Copy as Worker's Event would, returning its
   * id: named `name`, of Acme Construction unless `accountId` says
   * otherwise, in `payGroupId`.
   */
  async function addWorker(
    name: string,
    worker: Partial<WorkerRecord> & { payGroupId: string | null },
  ) {
    const id = worker.id ?? newId();
    await send("Worker added", {
      id,
      name,
      role: "Engineer",
      location: "London",
      status: "Active",
      email: `${id}@example.com`,
      country: "GB",
      region: null,
      startDate: "2026-01-05",
      accountId: acme,
      archived: false,
      version: 1,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: by,
      ...worker,
    });
    return id;
  }

  /**
   * Changes the Worker `id` in Entities' Copy as Worker's Event would, at
   * the next version: `Worker archived` when `changes` Archives them, else
   * `Worker changed`.
   */
  async function changeWorker(id: string, changes: Partial<WorkerRecord>) {
    const worker = heard.get(id)!;
    await send(changes.archived ? "Worker archived" : "Worker changed", {
      ...worker,
      ...changes,
      version: worker.version + 1,
    });
  }

  return { addLegalEntity, addPayGroup, addWorker, changeWorker };
}

/**
 * The Workers tab's rows, once they show, each as its name and the line
 * beneath it: the Pay group, and on an Internal Legal Entity " · " and the
 * Account or Unallocated.
 */
export async function rows() {
  const list = await screen.findByRole("list", { name: "Workers" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) =>
      [...item.firstElementChild!.children].map((line) => line.textContent),
    );
}

/** Opens the Workers tab's Pay group filter, giving the options it offers. */
export async function openPayGroupFilter() {
  fireEvent.keyDown(
    await screen.findByRole("combobox", { name: "Pay group" }),
    { key: "Enter" },
  );
  return screen.findAllByRole("option");
}
