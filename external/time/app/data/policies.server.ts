import type { Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import type { Kysely, Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  depthOf,
  inheritsAmountsUnit,
  type LayerAddress,
  takesUnitAbove,
} from "../lib/effective-policy.ts";
import {
  setupWithTypes,
  typesNamedIn,
} from "../lib/country-templates/adopting.ts";
import { templateAt } from "../lib/country-templates/index.ts";
import { ulid } from "../lib/ulid.ts";
import type {
  AddPolicyResult,
  AddPolicyWithResult,
  DealWithTemplateResult,
  PoliciesData,
  PolicySetup,
  RemovePolicyResult,
  SetupPart,
  SetupRefusal,
  TemplateOrigin,
} from "./policies-data.ts";
import {
  leaveYearIn,
  readPoliciesInUse,
  readPolicy,
} from "./policies-in-use.server.ts";
import { unitAbove } from "./policy-layers.server.ts";
import {
  holdBetween,
  holdDefault,
  holdTypes,
  lockedPolicy,
} from "./policy-rows.server.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";
import { createTypesData, createTypeWrites } from "./types-data.server.ts";
import { createPolicyReads } from "./policy-reads.server.ts";
import { setupEffect, switchEffect } from "./switch-effects.server.ts";
import { createPolicySettingsData } from "./policy-settings.server.ts";

/** Each route's `PoliciesData`, which the root middleware sets for the request. */
export const policiesDataContext = createContext<PoliciesData>();

/** A layer but the Default's. */
type CountryLayer = LayerAddress & { country: Country };

/** Rolls a Policy setup's transaction back, carrying why. */
class SetupRefused extends Error {
  readonly result: AddPolicyWithResult;
  constructor(result: AddPolicyWithResult) {
    super("A Policy setup was refused");
    this.result = result;
  }
}

/**
 * Time's Types and Policies, read and written as `author`, whom writes
 * record as their Author. Each write to a Type adds its Event to the
 * outbox in its own transaction, and drains the outbox to `publisher` once
 * it commits (ADR 0044): an Event it can't publish stays for the next drain
 * or `TimeOutboxSweep`. Policies are never announced.
 */
export function createPoliciesData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): PoliciesData {
  const {
    policyInUse,
    recordPolicyEdit,
    writeEntryIn,
    setLeaveYearIn,
    setTimesheetIn,
    setHolidaysIn,
  } = createPolicyEdits(author);
  const { typeNamed } = createTypeWrites(author);

  /**
   * `setup` once the Types it adds are there, in `trx`: each `newTypes` it
   * names added, or, where another Type has come to have its name, that one
   * in its place.
   */
  async function withNewTypes(
    trx: Transaction<DB>,
    setup: PolicySetup,
  ): Promise<PolicySetup> {
    const named = typesNamedIn(setup);
    const ids = new Map<string, string>();
    for (const type of setup.newTypes ?? []) {
      if (named.has(type.id)) ids.set(type.id, await typeNamed(trx, type));
    }
    return ids.size === 0
      ? setup
      : setupWithTypes(setup, (typeId) => ids.get(typeId) ?? typeId);
  }

  /** Whether `accountId` is an Account Time holds a Copy of, or none is named. */
  async function accountKnown(accountId: string | null) {
    if (accountId === null) return true;
    if (!ulid.test(accountId)) return false;
    const account = await db
      .selectFrom("accountCopies")
      .select("id")
      .where("id", "=", accountId)
      .executeTakeFirst();
    return account !== undefined;
  }

  /** What a layer is of that Time doesn't know: its Account, or its Region. */
  async function unknownIn({
    country,
    region,
    accountId,
  }: CountryLayer): Promise<"accountNotFound" | "regionNotFound" | undefined> {
    if (region !== null && !isRegionOf(country, region)) {
      return "regionNotFound";
    }
    return (await accountKnown(accountId)) ? undefined : "accountNotFound";
  }

  /**
   * The id of the Policy at `layer`, in use as `policyInUse` has it, from
   * `template`, if any. Any but a Country's sits under its Country's, taken
   * first, added if need be, then the layers between, in the order a save
   * holds them.
   */
  async function layerInUse(
    trx: Transaction<DB>,
    layer: CountryLayer,
    template?: TemplateOrigin,
  ): Promise<string> {
    if (depthOf(layer) > 1) {
      await policyInUse(trx, { ...layer, region: null, accountId: null });
      await holdBetween(trx, layer);
    }
    return policyInUse(trx, layer, template);
  }

  /**
   * The Policy at `layer`, added in `trx` for `asked` to be written to, with
   * the Types that adds, and everything `writeEntryIn` counts on held: its
   * id, and `asked` by the Types there are.
   */
  async function placed(
    trx: Transaction<DB>,
    layer: CountryLayer,
    asked: PolicySetup,
  ): Promise<{ id: string; setup: PolicySetup }> {
    // Held as the Country Policy is by `policyInUse`, so the units
    // compared below stay as they are until this commits, and before
    // it, where `writeEntryIn` would hold it.
    if (Object.values(asked.entries).some(takesUnitAbove)) {
      await holdDefault(trx);
    }
    const id = await layerInUse(
      trx,
      layer,
      layer.accountId === null ? asked.template : undefined,
    );
    // After the Policies, as any Type's lock is.
    const setup = await withNewTypes(trx, asked);
    await holdTypes(
      trx,
      Object.keys(setup.entries),
      setup.holidays?.kind === "floating" ? setup.holidays.typeId : undefined,
    );
    return { id, setup };
  }

  return {
    ...createTypesData(db, author, publisher),
    ...createPolicyReads(db),

    switchEffect(layer, change, today) {
      return switchEffect(db, author, layer, change, today);
    },
    setupEffect(layer, asked, today) {
      return setupEffect(
        db,
        author,
        layer,
        async (trx) => {
          // Held before the Types, whatever the setup says of their units,
          // as each one's own preview holds it.
          await holdDefault(trx);
          return (await placed(trx, layer, asked)).setup.entries;
        },
        today,
      );
    },

    async addPolicy(country, accountId, region = null) {
      const layer = { country, region, accountId };
      const unknown = await unknownIn(layer);
      if (unknown) return { ok: false, failure: unknown };
      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<AddPolicyResult> => {
          const id = await layerInUse(trx, layer);
          return { ok: true, value: await readPolicy(trx, id) };
        },
      );
    },

    async addPolicyWith(country, accountId, asked, today, region = null) {
      const layer = { country, region, accountId };
      const unknown = await unknownIn(layer);
      if (unknown) return { ok: false, failure: unknown };
      try {
        return await writeThenDrain(
          db,
          publisher,
          async (trx): Promise<AddPolicyWithResult> => {
            const inUse = await trx
              .selectFrom("policies")
              .select("id")
              .where("country", "=", country)
              .where("accountId", accountId === null ? "is" : "=", accountId)
              .where("region", region === null ? "is" : "=", region)
              .where("removed", "=", false)
              .executeTakeFirst();
            if (inUse) return { ok: false, failure: "inUse" };
            const { id, setup } = await placed(trx, layer, asked);
            const refuse = (part: SetupPart, refusal: SetupRefusal) => {
              throw new SetupRefused({
                ok: false,
                failure: "refused",
                part,
                refusal,
              });
            };
            const inUseNow = await readPoliciesInUse(trx, country);
            for (const [typeId, entry] of Object.entries(setup.entries)) {
              const unit = unitAbove(inUseNow, layer, typeId);
              if (
                inheritsAmountsUnit(entry) &&
                setup.inheritedUnits[typeId] !== unit
              ) {
                refuse(typeId, { ok: false, failure: "unitChanged", unit });
              }
              const set = await writeEntryIn(trx, id, typeId, entry, today);
              if (!set.ok) refuse(typeId, set);
            }
            if (setup.leaveYear) {
              const set = await setLeaveYearIn(trx, id, setup.leaveYear);
              if (!set.ok) refuse("leaveYear", set);
            }
            if (setup.timesheet) {
              const set = await setTimesheetIn(trx, id, setup.timesheet);
              if (!set.ok) refuse("timesheet", set);
            }
            if (setup.holidays) {
              const set = await setHolidaysIn(trx, id, setup.holidays, today);
              if (!set.ok) refuse("holidays", set);
            }
            return { ok: true, value: await readPolicy(trx, id) };
          },
        );
      } catch (error) {
        if (error instanceof SetupRefused) return error.result;
        throw error;
      }
    },

    removePolicy(id) {
      return writeThenDrain(
        db,
        publisher,
        async (trx): Promise<RemovePolicyResult> => {
          const current = await lockedPolicy(trx, id);
          if (!current) return { ok: false, failure: "notFound" };
          const setsType = await trx
            .selectFrom("policyTypes")
            .select("typeId")
            .where("policyId", "=", id)
            .executeTakeFirst();
          const under =
            current.country !== null && depthOf(current) === 1
              ? await trx
                  .selectFrom("policies")
                  .select("id")
                  .where("country", "=", current.country)
                  .where((eb) =>
                    eb.or([
                      eb("accountId", "is not", null),
                      eb("region", "is not", null),
                    ]),
                  )
                  .where("removed", "=", false)
                  .executeTakeFirst()
              : undefined;
          if (
            current.country === null ||
            leaveYearIn(current) !== null ||
            current.holidays !== null ||
            current.timesheet !== null ||
            current.standardDayMinutes !== null ||
            current.fullTimeWeekDays !== null ||
            setsType ||
            under
          ) {
            return { ok: false, failure: "notEmpty" };
          }
          await recordPolicyEdit(trx, current, {}, {}, { removed: true });
          return { ok: true, value: undefined };
        },
      );
    },

    dealWithTemplate(id, version) {
      return db
        .transaction()
        .execute(async (trx): Promise<DealWithTemplateResult> => {
          const current = await lockedPolicy(trx, id);
          if (!current) return { ok: false, failure: "notFound" };
          const {
            templateCode: code,
            templateVersion,
            templateDealtWith,
          } = current;
          if (code === null || !templateAt(code, version)) {
            return { ok: false, failure: "noSuchVersion" };
          }
          if (version > Math.max(templateVersion!, templateDealtWith ?? 0)) {
            await recordPolicyEdit(
              trx,
              current,
              {},
              {},
              { templateDealtWith: version },
            );
          }
          return { ok: true, value: await readPolicy(trx, id) };
        });
    },
    ...createPolicySettingsData(db, author, publisher),
  };
}
