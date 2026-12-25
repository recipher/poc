import { accounts, members } from "@poc/account/seed";
import type { Seed } from "@poc/db";
import { applyToCopy, seedCopy } from "@poc/events/server";
import { workers } from "@poc/worker/seed";
import { legalEntities, payGroups } from "@poc/worker/seeded-entities";

import { fillCopy } from "../app/data/fill-copy.server.ts";
import {
  archivedAccount,
  archivedLegalEntity,
  archivedPayGroup,
  archivedWorker,
  localWorkerFields,
  payRuns,
} from "./seeded-local-copies.ts";
import type { DB } from "./types.ts";

/** Home's Copy of the Workers Worker seeds. */
const workerCopies = workers.map((worker) => ({
  id: worker.id,
  name: worker.name,
  status: worker.status,
  email: worker.email,
  country: worker.country,
  accountId: worker.accountId,
  payGroupId: null,
  startDate: worker.startDate,
  leavingDate: worker.leavingDate,
}));

/** Home's Copy of the Accounts Account seeds, with their members. */
const accountCopies = accounts.map(({ id, name, status, ownerEmail }) => ({
  id,
  name,
  status,
  ownerEmail,
  memberEmails: members
    .filter((member) => member.accountId === id)
    .map(({ email }) => email),
}));

/**
 * Home's Copies of Workers and Accounts, and those of Entities' and Track's
 * records only locally (`localSeed`).
 */
export const seed: Seed<DB> = async (db) => {
  await seedCopy(db, "workerCopies", workerCopies);
  await seedCopy(db, "accountCopies", accountCopies);
  // A row from before the Copies kept more than a status, still as seeded,
  // which `seedCopy` leaves alone.
  for (const row of workerCopies) {
    await fillCopy(db, "workerCopies", { ...row, archived: false, version: 1 });
  }
  for (const row of accountCopies) {
    await fillCopy(db, "accountCopies", {
      ...row,
      archived: false,
      version: 1,
    });
  }
};

/**
 * `seed`, then, for a local database and the tests, where no Entities or
 * Track runs beside Home to announce them: Home's Copies of the Legal
 * Entities and Pay groups Entities seeds, and the fixtures of
 * `seeded-local-copies.ts`, dated from `today`. Never on a deployed stage:
 * there Entities', and Track's, `npm run announce` fill them with what those
 * Apps really hold (ADR 0045).
 *
 * Run again, it dates the fixtures from the new `today`, leaving a Worker
 * that Events have moved on as they are.
 */
export const localSeedOn =
  (today: string): Seed<DB> =>
  async (db) => {
    await seed(db);
    await seedCopy(db, "legalEntityCopies", legalEntities);
    await seedCopy(db, "payGroupCopies", payGroups);
    // Archived, as `seedCopy` seeds none.
    await applyToCopy(db, "workerCopies", archivedWorker);
    await applyToCopy(db, "accountCopies", archivedAccount);
    await applyToCopy(db, "legalEntityCopies", archivedLegalEntity);
    await applyToCopy(db, "payGroupCopies", archivedPayGroup);
    for (const { id, fields } of localWorkerFields(today)) {
      await db
        .updateTable("workerCopies")
        .set(fields)
        .where("id", "=", id)
        .where("version", "=", 1)
        .execute();
    }
    await db
      .insertInto("payRunCopies")
      .values(
        payRuns(today).map((run) => ({
          ...run,
          milestones: JSON.stringify(run.milestones),
        })),
      )
      .onConflict((oc) =>
        oc.column("id").doUpdateSet((eb) => ({
          payDate: eb.ref("excluded.payDate"),
          milestones: eb.ref("excluded.milestones"),
        })),
      )
      .execute();
  };

/** `localSeedOn` the day it runs, in UTC. */
export const localSeed: Seed<DB> = (db) =>
  localSeedOn(new Date().toISOString().slice(0, 10))(db);
