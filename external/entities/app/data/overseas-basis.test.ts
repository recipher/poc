// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { supportingAnnouncedEventsIn } from "./record-events.server.ts";
import type { OverseasBasisInput } from "./overseas-basis-input.server.ts";

// The cases add Payroll providers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@ours.test" };
const publisher = memoryPublisher<EntitiesEvent>();
/** The day it is, which cases move on. */
let day: string;
const data = createEntitiesData(db, alice, publisher, {
  ownDomains: ["ours.test"],
  today: () => day,
});

beforeEach(() => {
  day = "2026-12-28";
});

/** Adds a Payroll provider in `country`, forgetting what that announced. */
async function providerIn(country: Country = "IE") {
  const input = {
    name: `Payroll ${newId()}`,
    kind: "internal",
    country,
    region: null,
  } as const;
  const added = await data.addPayrollProvider(input);
  if (!added.ok) throw new Error(added.failure);
  publisher.published.length = 0;
  return { id: added.value.id, input };
}

const idta = {
  kind: "idta",
  reference: "SECRET-REFERENCE",
  note: "SECRET-NOTE",
  country: "IE",
  reviewDate: "2027-12-28",
} as const satisfies OverseasBasisInput;
const carried = { country: "IE", reviewDate: "2027-12-28" };

const lastChange = async (id: string) =>
  (await data.listPayrollProviderChanges(id)).changes[0];
/** Each `Payroll provider changed` published since the last look. */
const announced = () =>
  publisher.published.splice(0).map(({ detail }) => detail);

describe("a Payroll provider's Overseas basis", () => {
  it("is recorded on an Internal one abroad too, as a Change by the User", async () => {
    const { id } = await providerIn();
    expect(await data.findOverseasBasis(id)).toBeNull();

    expect(await data.recordOverseasBasis(id, idta)).toEqual({
      ok: true,
      value: idta,
    });

    expect(await data.findOverseasBasis(id)).toEqual(idta);
    expect(await lastChange(id)).toMatchObject({
      kind: "edited",
      by: alice,
      before: { overseasBasis: null },
      after: { overseasBasis: idta },
    });
  });

  it("may have a review date from today to 12 months ahead", async () => {
    const { id } = await providerIn();
    for (const [reviewDate, ok] of [
      ["2026-12-27", false],
      ["2026-12-28", true],
      ["2027-12-28", true],
      ["2027-12-29", false],
    ] as const) {
      expect(
        await data.recordOverseasBasis(id, { ...idta, reviewDate }),
      ).toMatchObject(ok ? { ok } : { ok, failure: "reviewDate" });
    }
  });

  it("is refused in the UK, for a Country the provider has left, and once Archived", async () => {
    const uk = await providerIn("GB");
    expect(
      await data.recordOverseasBasis(uk.id, { ...idta, country: "GB" }),
    ).toEqual({ ok: false, failure: "inUk" });

    const { id } = await providerIn("DE");
    expect(await data.recordOverseasBasis(id, idta)).toEqual({
      ok: false,
      failure: "otherCountry",
    });

    await data.archivePayrollProvider(id);
    const archived = { ok: false, failure: "archived" };
    expect(
      await data.recordOverseasBasis(id, { ...idta, country: "DE" }),
    ).toEqual(archived);
    expect(await data.removeOverseasBasis(id)).toEqual(archived);
    expect(await data.removeOverseasBasis(newId())).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("writes nothing for one recorded again as it was, or removed from none", async () => {
    const { id } = await providerIn();
    await data.removeOverseasBasis(id);
    expect(announced()).toEqual([]);
    await data.recordOverseasBasis(id, idta);
    expect(announced()).toHaveLength(1);
    await data.recordOverseasBasis(id, idta);
    expect(announced()).toEqual([]);
    expect((await data.listPayrollProviderChanges(id)).changes).toHaveLength(2);
  });

  it("is removed, as a Change", async () => {
    const { id } = await providerIn();
    await data.recordOverseasBasis(id, idta);

    expect(await data.removeOverseasBasis(id)).toEqual({
      ok: true,
      value: null,
    });

    expect(await data.findOverseasBasis(id)).toBeNull();
    expect(await lastChange(id)).toMatchObject({
      before: { overseasBasis: idta },
      after: { overseasBasis: null },
    });
  });

  it("goes with a new Country, in the same Change, and doesn't come back with the old one", async () => {
    const { id, input } = await providerIn();
    await data.recordOverseasBasis(id, idta);

    await data.editPayrollProvider(id, { ...input, name: `${input.name} 2` });
    expect(await data.findOverseasBasis(id)).toEqual(idta);

    await data.editPayrollProvider(id, { ...input, country: "DE" });
    expect(await data.findOverseasBasis(id)).toBeNull();
    expect(await lastChange(id)).toMatchObject({
      before: { country: "IE", overseasBasis: idta },
      after: { country: "DE", overseasBasis: null },
    });

    await data.editPayrollProvider(id, input);
    expect(await data.findOverseasBasis(id)).toBeNull();
  });

  it("counts as none if a server a deploy behind moved the provider and left it", async () => {
    const { id } = await providerIn();
    await data.recordOverseasBasis(id, idta);
    await owner
      .updateTable("payrollProviders")
      .set({ country: "DE" })
      .where("id", "=", id)
      .execute();

    expect(await data.findOverseasBasis(id)).toBeNull();
    const event = (
      await supportingAnnouncedEventsIn(db, "payrollProviders", alice)
    ).find(
      ({ detail }) =>
        "payrollProvider" in detail && detail.payrollProvider.id === id,
    );
    expect(event).toMatchObject({
      detail: { payrollProvider: { overseasBasis: null } },
    });
  });
});

describe("the Events of a Payroll provider with an Overseas basis", () => {
  it("carry its Country and review date, before and after, and never its reference or note", async () => {
    const { id, input } = await providerIn();
    const every: unknown[] = [];
    const next = () => {
      const events = announced();
      every.push(...events);
      expect(events).toHaveLength(1);
      return events[0];
    };

    await data.recordOverseasBasis(id, idta);
    expect(next()).toMatchObject({
      payrollProvider: { id, overseasBasis: carried },
      before: { overseasBasis: null },
    });

    // Another ground and date: what it was is in `before`.
    day = "2027-01-28";
    await data.recordOverseasBasis(id, { ...idta, reviewDate: "2028-01-28" });
    expect(next()).toMatchObject({
      payrollProvider: { overseasBasis: { reviewDate: "2028-01-28" } },
      before: { overseasBasis: carried },
    });

    // Only the note, which no Event may say, but a Copy's version keeps up.
    await data.recordOverseasBasis(id, {
      ...idta,
      note: "SECRET-NOTE 2",
      reviewDate: "2028-01-28",
    });
    expect(next()).toMatchObject({ payrollProvider: { version: 4 } });

    await data.archivePayrollProvider(id);
    next();
    await data.restorePayrollProvider(id);
    next();

    await data.editPayrollProvider(id, { ...input, country: "DE" });
    expect(next()).toMatchObject({
      payrollProvider: { country: "DE", overseasBasis: null },
      before: {
        country: "IE",
        overseasBasis: { country: "IE", reviewDate: "2028-01-28" },
      },
    });

    await data.recordOverseasBasis(id, { ...idta, country: "DE" });
    next();
    every.push(
      ...(await supportingAnnouncedEventsIn(db, "payrollProviders", alice)),
    );
    await data.removeOverseasBasis(id);
    expect(next()).toMatchObject({
      payrollProvider: { overseasBasis: null },
      before: { overseasBasis: { ...carried, country: "DE" } },
    });

    expect(JSON.stringify(every)).toContain("2028-01-28");
    expect(JSON.stringify(every)).not.toMatch(/SECRET|reference|note/i);
  });
});
