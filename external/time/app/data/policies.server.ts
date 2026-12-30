import type { Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import { type Publisher, writeThenDrain } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import type { Kysely, Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  inheritsAmountsUnit,
  isCountrys,
  isUnderCountrys,
  type LayerAddress,
  setsNothing,
  restsOnAbove,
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
import { readPoliciesInUse, readPolicy } from "./policies-in-use.server.ts";
import { unitAbove } from "./policy-layers.server.ts";
import {
  holdBetween,
  holdDefault,
  holdTypes,
  lockedPolicy,
} from "./policy-rows.server.ts";
import { createPolicyEdits } from "./policy-edits.server.ts";
import { createTypesData, createTypeWrites } from "./types-data.server.ts";
import { leaversEffects } from "./leavers-effect.server.ts";
import { takenEffects } from "./taken-effects.server.ts";
import { createPolicyReads } from "./policy-reads.server.ts";
import {
  rolledBack,
  setupEffect,
  switchEffect,
} from "./switch-effects.server.ts";
import { createPolicySettingsData } from "./policy-settings.server.ts";

export const policiesDataContext = createContext<PoliciesData>();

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

  async function withNewTypes(
    trx: Transaction<DB>,
    setup: PolicySetup,
  ): Promise<{ setup: PolicySetup; ids: ReadonlyMap<string, string> }> {
    const named = typesNamedIn(setup);
    const ids = new Map<string, string>();
    for (const type of setup.newTypes ?? []) {
      if (named.has(type.id)) ids.set(type.id, await typeNamed(trx, type));
    }
    return {
      setup:
        ids.size === 0
          ? setup
          : setupWithTypes(setup, (typeId) => ids.get(typeId) ?? typeId),
      ids,
    };
  }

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

  async function unknownIn({
    country,
    region,
    accountId,
  }: LayerAddress<Country>): Promise<
    "accountNotFound" | "regionNotFound" | undefined
  > {
    if (region !== null && !isRegionOf(country, region)) {
      return "regionNotFound";
    }
    return (await accountKnown(accountId)) ? undefined : "accountNotFound";
  }

  async function layerInUse(
    trx: Transaction<DB>,
    layer: LayerAddress<Country>,
    template?: TemplateOrigin,
  ): Promise<string> {
    if (isUnderCountrys(layer)) {
      await policyInUse(trx, { ...layer, region: null, accountId: null });
      await holdBetween(trx, layer);
    }
    return policyInUse(trx, layer, template);
  }

  async function placed(
    trx: Transaction<DB>,
    layer: LayerAddress<Country>,
    asked: PolicySetup,
  ): Promise<{
    id: string;
    setup: PolicySetup;
    /** The ids its new Types are stored with, by those `asked` gave them. */
    ids: ReadonlyMap<string, string>;
  }> {
    // Held as the Country Policy is by `policyInUse`, so the units
    // compared below stay as they are until this commits, and before
    // it, where `writeEntryIn` would hold it.
    if (Object.values(asked.entries).some(restsOnAbove)) {
      await holdDefault(trx);
    }
    const id = await layerInUse(
      trx,
      layer,
      layer.accountId === null ? asked.template : undefined,
    );
    // After the Policies, as any Type's lock is.
    const { setup, ids } = await withNewTypes(trx, asked);
    await holdTypes(
      trx,
      Object.keys(setup.entries),
      setup.holidays?.kind === "floating" ? setup.holidays.typeId : undefined,
    );
    return { id, setup, ids };
  }

  /**
   * What `effectsOf` finds adding the Policy at `layer` as `asked` would do, by
   * Type, writing nothing: its new Types by the ids asked with, as the ones
   * stored are undone.
   */
  function ofSetup<Effect extends { typeId: string }>(
    layer: LayerAddress<Country>,
    asked: PolicySetup,
    effectsOf: (
      trx: Transaction<DB>,
      setup: PolicySetup,
    ) => Promise<readonly Effect[]>,
  ): Promise<Effect[]> {
    return rolledBack(db, async (trx) => {
      await holdDefault(trx);
      const { setup, ids } = await placed(trx, layer, asked);
      const askedIds = new Map([...ids].map(([id, stored]) => [stored, id]));
      return (await effectsOf(trx, setup)).map((effect) => ({
        ...effect,
        typeId: askedIds.get(effect.typeId) ?? effect.typeId,
      }));
    });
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

    setupLeaversEffects(layer, asked, today) {
      return ofSetup(layer, asked, (trx, setup) =>
        leaversEffects(trx, layer, setup, today),
      );
    },
    setupTakenEffects(layer, asked, today) {
      return ofSetup(layer, asked, (trx, setup) =>
        takenEffects(trx, layer, setup, today),
      );
    },

    async addPolicy(layer) {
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

    async addPolicyWith(layer, asked, today) {
      const unknown = await unknownIn(layer);
      if (unknown) return { ok: false, failure: unknown };
      try {
        return await writeThenDrain(
          db,
          publisher,
          async (trx): Promise<AddPolicyWithResult> => {
            const { id, setup } = await placed(trx, layer, asked);
            // Read once it's locked, so none sets anything there meanwhile.
            if (!setsNothing(await readPolicy(trx, id))) {
              throw new SetupRefused({ ok: false, failure: "inUse" });
            }
            const refuse = (part: SetupPart, refusal: SetupRefusal) => {
              throw new SetupRefused({
                ok: false,
                failure: "refused",
                part,
                refusal,
              });
            };
            const inUseNow = await readPoliciesInUse(trx, layer.country);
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
          const under =
            current.country !== null && isCountrys(current)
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
            !setsNothing(await readPolicy(trx, id)) ||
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
