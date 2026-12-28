// Time's side of receiving Worker's Events: applies them to Time's Copy of
// Workers, and clears the cached lists of whoever the change moves. A move
// Recounts the Worker's Time off to come, and Archiving them cancels their
// Requested Time off.
// `receive` (`receive.server.ts`) hands it Worker's Events.
import {
  type WorkerAnnouncedEvent,
  workerAnnouncedDetailType,
  type WorkerEvent,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { accountEmailKeys, emailKeys } from "./account-email-keys.server.ts";
import {
  carryOverCauses,
  fixCarryOversAgain,
} from "./carry-overs-fixed-again.server.ts";
import { recordWorkersStartedCounting } from "./counting-since.server.ts";
import {
  beforeCalendarChange,
  cancelRequested,
  type RecountCause,
  recount,
  systemCauses,
} from "./recount.server.ts";
import {
  fixRedrawnCarryOvers,
  redrawCarryOvers,
} from "./redrawn-carry-overs.server.ts";
import { lockWorker } from "./time-off-core.server.ts";

/** What a Worker's Working days rest on, of their own. */
interface Placed {
  country: string;
  region: string | null;
  accountId: string | null;
  payGroupId: string | null;
}

/** Why a move from `was` to `is` Recounts, or `undefined` for none. */
function causeOf(was: Placed, is: Placed): RecountCause | undefined {
  if (was.country !== is.country) return systemCauses.countryChanged;
  if (was.region !== is.region) return systemCauses.regionChanged;
  if (was.accountId !== is.accountId) return systemCauses.accountChanged;
  // Their Legal Entity's Closures and Worked Holidays (ADR 0082).
  if (was.payGroupId !== is.payGroupId) return systemCauses.payGroupChanged;
  return undefined;
}

/**
 * Applies a Worker Event to `worker_copies` with `applyToCopy`: the whole
 * Worker but its audit fields, where a higher `version` wins, so a repeat
 * or an older version arriving late changes nothing. `Worker added`,
 * `changed`, `archived`, `restored` and `announced` apply alike; Archived
 * Workers stay as rows, and it never deletes.
 *
 * When the Copy changes, in the same transaction, it clears the cached
 * Worker lists (ADR 0035) of the Worker themself, by their email before and
 * after, and of the Owners and Account members of their Account before and
 * after, read from Time's Copy of Accounts: who may view a Worker follows
 * their email and Account. Worker drains its tuples before it publishes, so
 * FGA already has the change. `Worker announced` clears nothing: it changes
 * no record, only fills the Copy.
 *
 * When a newer version moves the Worker's Country, Region, Account or Pay
 * group, announced or not, it first writes their Open Absence up to
 * `today` by where they were, then applies the Event and Recounts their
 * Time off to come (`recount`) with the cause. When it Archives them, it cancels their
 * Requested Time off (`cancelRequested`), before any Recount; restoring
 * brings nothing back. All in the one transaction.
 *
 * Before it applies a newer Event that changes the Leaving date, it writes
 * the Worker's Open Absence up to `today`, stopping at the old Leaving date
 * (`beforeCalendarChange`), so the days it counted stay counted. A newer
 * Event that changes the Start date or Leaving date fixes the Worker's
 * Carry-overs again (`fixCarryOversAgain`), under their lock (ADR 0067):
 * those of the closed Leave years between the old date and the new, and any
 * other whose stored Steps now give another Allowance (ADR 0105), their
 * stored Allowance, picked again by its Steps, pro-rated to the new dates, carrying nothing where the
 * Worker is no longer employed on the anchor day, then on down the chain,
 * each one changed with its Change by System, "Start date changed" or
 * "Leaving date changed". One that changes the Service date fixes again only
 * those whose stored Steps now give another Allowance, as "Service date
 * changed". A changed Start date first redraws the Leave years worked out
 * from it, the closed ones too (`redrawCarryOvers`, ADR 0104), so that each
 * one's Change holds its dates and days before and after. It recounts nothing and announces nothing:
 * Entitlements and Balances of open Leave years follow when read.
 */
export async function receiveWorker(
  db: Kysely<DB>,
  event: WorkerEvent | WorkerAnnouncedEvent,
  today: string,
): Promise<void> {
  const { worker, before } = event.detail;
  const leavingDate = worker.leavingDate ?? null;
  // None from a publisher before Workers had one.
  const serviceDate = worker.serviceDate ?? null;
  await db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("workerCopies")
      .select([
        "country",
        "region",
        "accountId",
        "payGroupId",
        "archived",
        "startDate",
        "serviceDate",
        "leavingDate",
        "version",
      ])
      .where("id", "=", worker.id)
      .forUpdate()
      .executeTakeFirst();
    const newer = held !== undefined && held.version < worker.version;
    const cause = newer
      ? causeOf(held, {
          country: worker.country,
          region: worker.region ?? null,
          accountId: worker.accountId,
          payGroupId: worker.payGroupId ?? null,
        })
      : undefined;
    // A changed Leaving date moves where Open Absence stops counting, so it
    // too is written up to today by the old one first.
    if (cause || (newer && held.leavingDate !== leavingDate)) {
      await beforeCalendarChange(trx, [worker.id], today);
    }
    const applied = await applyToCopy<DB, "workerCopies">(trx, "workerCopies", {
      id: worker.id,
      name: worker.name,
      role: worker.role,
      location: worker.location,
      status: worker.status,
      email: worker.email,
      // A Country code, as Worker keeps it: Events carry it as a string.
      country: worker.country as Country,
      // None from a publisher before Workers had a Region or Pay group.
      region: worker.region ?? null,
      startDate: worker.startDate,
      serviceDate,
      // None from a publisher before Workers had a Leaving date.
      leavingDate,
      accountId: worker.accountId,
      payGroupId: worker.payGroupId ?? null,
      archived: worker.archived,
      version: worker.version,
    });
    if (applied && newer && worker.archived && !held.archived) {
      await cancelRequested(trx, worker.id, today);
    }
    if (applied && cause) await recount(trx, [worker.id], today, cause);
    if (
      applied &&
      newer &&
      (held.country !== worker.country ||
        held.region !== (worker.region ?? null) ||
        held.accountId !== worker.accountId)
    ) {
      const accountIds = [held.accountId, worker.accountId].filter(
        (id): id is string => id !== null,
      );
      const archivedByAccount = new Map(
        accountIds.length === 0
          ? []
          : (
              await trx
                .selectFrom("accountCopies")
                .select(["id", "archived"])
                .where("id", "in", accountIds)
                .execute()
            ).map(({ id, archived }) => [id, archived]),
      );
      await recordWorkersStartedCounting(
        trx,
        [
          {
            workerId: worker.id,
            before: {
              country: held.country,
              region: held.region,
              accountId: held.accountId,
              accountArchived:
                held.accountId !== null &&
                (archivedByAccount.get(held.accountId) ?? false),
            },
            after: {
              country: worker.country,
              region: worker.region ?? null,
              accountId: worker.accountId,
              accountArchived:
                worker.accountId !== null &&
                (archivedByAccount.get(worker.accountId) ?? false),
            },
          },
        ],
        today,
      );
    }
    if (applied && newer) {
      await fixForEmployment(trx, worker.id, today, {
        startDate: [held.startDate, worker.startDate],
        serviceDate: [held.serviceDate, serviceDate],
        leavingDate: [held.leavingDate, leavingDate],
      });
    }
    if (!applied || event.detailType === workerAnnouncedDetailType) return;
    const accounts = [worker.accountId, before?.accountId].filter(
      (id) => typeof id === "string",
    );
    await listCache<DB>(trx).clear([
      ...new Set([
        ...emailKeys(worker.email, before?.email),
        ...(await accountEmailKeys(trx, accounts)),
      ]),
    ]);
  });
}

/** The last day there is, for a Leaving date there isn't. */
const never = "9999-12-31";

/**
 * Fixes the Worker's Carry-overs again, in `trx` under their lock, for a
 * Start date or Leaving date that changed from the first of each pair to
 * the second: those whose closed Leave year lies between the two, or whose
 * stored Steps now give another Allowance, then on
 * down the chain (`fixCarryOversAgain`), the Start date's first. Before
 * either, for a changed Service date, those whose Steps alone now give
 * another, so that it's named for them whatever changed with it. A changed
 * Start date redraws the Leave years worked out from it before its fix
 * (`fixRedrawnCarryOvers`).
 */
async function fixForEmployment(
  trx: Transaction<DB>,
  workerId: string,
  today: string,
  changed: {
    startDate: [string, string];
    serviceDate: [string | null, string | null];
    leavingDate: [string | null, string | null];
  },
): Promise<void> {
  const [wasStart, isStart] = changed.startDate;
  const [wasLeaving, isLeaving] = changed.leavingDate.map(
    (date) => date ?? never,
  ) as [string, string];
  const fixes = [
    { was: wasStart, is: isStart, cause: carryOverCauses.startDateChanged },
    {
      was: wasLeaving,
      is: isLeaving,
      cause: carryOverCauses.leavingDateChanged,
    },
  ].filter(({ was, is }) => was !== is);
  const [wasService, isService] = changed.serviceDate;
  const serviceChanged = wasService !== isService;
  if (fixes.length === 0 && !serviceChanged) return;
  await lockWorker(trx, workerId);
  if (serviceChanged) {
    await fixCarryOversAgain(trx, {
      workerId,
      cause: carryOverCauses.serviceDateChanged,
      today,
    });
  }
  const redrawn =
    wasStart === isStart
      ? undefined
      : await redrawCarryOvers(trx, {
          workerId,
          startDateWas: wasStart,
          today,
        });
  for (const { was, is, cause } of fixes) {
    const changed = {
      workerId,
      from: was < is ? was : is,
      to: was < is ? is : was,
      today,
    };
    if (redrawn && cause === carryOverCauses.startDateChanged) {
      await fixRedrawnCarryOvers(trx, { ...changed, redrawn });
    } else {
      await fixCarryOversAgain(trx, { ...changed, cause });
    }
  }
}
