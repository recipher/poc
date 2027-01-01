import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { screen, within } from "@testing-library/react";

import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeData } from "../data/workers.server";
import {
  type CarryOverRule,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies";
import { renderAt } from "./render";
import { setUpDay } from "./set-up-day.ts";

export const perYear = (
  allowance: number,
  carryOver: CarryOverRule = noCarryOver,
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance, carryOver },
});

export const annual = perYear(25);

export const grid = async (name: string) =>
  within(await screen.findByRole("table", { name: `${name} Policy` }));

/** The open dialog. */
export const dialog = async () => within(await screen.findByRole("dialog"));

/** What asks before a dialog does something, over it. */
export const asked = async () =>
  within(await screen.findByRole("dialog", { name: /\?$/ }));

/**
 * A Policy's page for a test file, over a database of its own. A Type offered
 * stays in the Default, so in every grid drawn after it: a file whose tests
 * add many gets slow, and CI's waits run out. Split it by what it covers.
 */
export async function policyPages() {
  const db = await testDb<DB>();
  const data = createTimeData(db);
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  const policies = createPoliciesData(db, alice, memoryPublisher());
  const entitlements = createEntitlementsData(db, alice, memoryPublisher());

  /** Opens `url` as alice, an Administrator. */
  function open(url: string) {
    renderAt(url, data, { email: alice.email, policies, entitlements });
  }

  /** Adds a Type offered in the Default as `settings`. */
  async function offered(name: string, settings: TypeSettings = annual) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, added.value.id, settings, setUpDay);
    return added.value;
  }

  /** Adds the Policy at a layer. */
  async function addedPolicy(
    country: Country,
    accountId: string | null = null,
    region: string | null = null,
  ) {
    const added = await policies.addPolicy({ country, region, accountId });
    if (!added.ok) throw new Error(`${country} was refused`);
    return added.value;
  }

  /** Archives every seeded Worker, for a test that counts only its own. */
  const archiveSeeded = () =>
    db.updateTable("workerCopies").set({ archived: true }).execute();

  /** Adds a Worker of `country`, there since 2015. */
  async function addedWorker(
    country: Country,
    name: string,
    leavingDate: string | null = null,
  ) {
    const first = await db
      .selectFrom("workerCopies")
      .selectAll()
      .limit(1)
      .executeTakeFirstOrThrow();
    await db
      .insertInto("workerCopies")
      .values({
        ...first,
        id: newId(),
        name,
        country,
        region: null,
        accountId: null,
        startDate: "2015-01-01",
        serviceDate: null,
        leavingDate,
        archived: false,
      })
      .execute();
  }

  return {
    db,
    data,
    alice,
    policies,
    entitlements,
    open,
    offered,
    addedPolicy,
    addedWorker,
    archiveSeeded,
  };
}
