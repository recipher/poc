// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import { receive } from "../app/data/receive.server.ts";
import { lacksOverseasBasis } from "../app/lib/overseas-basis.ts";
import { filesDataOf } from "../app/test/data.ts";
import { noFilters } from "../app/lib/everything.ts";
import { counterpartyTypes, transferStatuses } from "../app/lib/transfers.ts";
import { keysIn, testStorage } from "../app/test/storage.ts";
import { putSeededFiles } from "../storage/seeded-files.ts";
import { workerEvent, workerRecord } from "../app/test/events.ts";
import { localSeed } from "./seed.ts";
import { seededTransfers } from "./seeded-transfers.ts";
import type { DB } from "./types.ts";

// The harness's template is already seeded, with `testSeed`.
const db = await testDb<DB>({ owner: true });

/** The seeded Worker `name`, with the Legal Entity of their Pay group. */
const worker = (name: string) =>
  db
    .selectFrom("workerCopies")
    .leftJoin("payGroupCopies", "payGroupCopies.id", "workerCopies.payGroupId")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "payGroupCopies.legalEntityId",
    )
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select([
      "accountCopies.name as account",
      "legalEntityCopies.legalName as legalEntity",
      "legalEntityCopies.accountId as legalEntityAccountId",
    ])
    .where("workerCopies.name", "=", name)
    .executeTakeFirst();

describe("Files' local seed", () => {
  it("holds Workers of their Account's Legal Entity, of an Internal one, and of none", async () => {
    expect(await worker("Oliver Bennett")).toMatchObject({
      account: "Acme Construction",
      legalEntity: "Acme Construction Ltd",
    });
    expect(await worker("Sanne Visser")).toEqual({
      account: "Acme Construction",
      legalEntity: "Recipher B.V.",
      legalEntityAccountId: null,
    });
    expect(await worker("Lotte Peeters")).toMatchObject({
      account: "Cobalt Facilities",
      legalEntity: null,
    });
    expect(await worker("Hannah Price")).toMatchObject({
      account: null,
      legalEntity: null,
    });
  });

  it("holds Accounts with a Legal Entity and one with none", async () => {
    const rows = await db
      .selectFrom("accountCopies")
      .leftJoin(
        "legalEntityCopies",
        "legalEntityCopies.accountId",
        "accountCopies.id",
      )
      .select("accountCopies.name")
      .where("legalEntityCopies.id", "is", null)
      .execute();

    expect(rows).toEqual([{ name: "Cobalt Facilities" }]);
  });

  it("holds Payroll providers of both kinds, named by a Legal Entity, by a Pay group and by neither", async () => {
    const providers = await db
      .selectFrom("payrollProviderCopies")
      .select((eb) => [
        "name",
        "kind",
        "country",
        eb
          .exists(
            eb
              .selectFrom("legalEntityCopies")
              .select("id")
              .whereRef(
                "legalEntityCopies.payrollProviderId",
                "=",
                "payrollProviderCopies.id",
              ),
          )
          .as("byLegalEntity"),
        eb
          .exists(
            eb
              .selectFrom("payGroupCopies")
              .select("id")
              .whereRef(
                "payGroupCopies.payrollProviderId",
                "=",
                "payrollProviderCopies.id",
              ),
          )
          .as("byPayGroup"),
      ])
      .orderBy("name")
      .execute();

    expect(providers).toEqual([
      {
        name: "Liffey Payroll Bureau",
        kind: "external",
        country: "IE",
        byLegalEntity: true,
        byPayGroup: false,
      },
      {
        name: "Lohnwerk GmbH",
        kind: "external",
        country: "DE",
        byLegalEntity: false,
        byPayGroup: false,
      },
      {
        name: "Northgate Payroll Services",
        kind: "external",
        country: "GB",
        byLegalEntity: true,
        byPayGroup: true,
      },
      {
        name: "Recipher Payroll",
        kind: "internal",
        country: "GB",
        byLegalEntity: true,
        byPayGroup: true,
      },
      {
        name: "Recipher Payroll NL",
        kind: "internal",
        country: "NL",
        byLegalEntity: true,
        byPayGroup: false,
      },
    ]);
  });

  it("gives Payroll providers abroad an Overseas basis, but for one, and keeps it in force", async () => {
    const lacking = async () =>
      (
        await db
          .selectFrom("payrollProviderCopies")
          .select([
            "name",
            "country as providerCountry",
            "overseasBasisCountry",
            "overseasBasisReviewDate",
          ])
          .execute()
      )
        .filter((provider) => lacksOverseasBasis(provider))
        .map(({ name }) => name);
    expect(await lacking()).toEqual(["Recipher Payroll NL"]);

    // Seeded long ago, or before Files seeded any.
    await db
      .updateTable("payrollProviderCopies")
      .set({ overseasBasisReviewDate: "2026-01-01" })
      .where("name", "=", "Liffey Payroll Bureau")
      .execute();
    await localSeed(db);

    expect(await lacking()).toEqual(["Recipher Payroll NL"]);
  });

  it("gives every Legal Entity a seeded Operations team", async () => {
    const legalEntities = await db
      .selectFrom("legalEntityCopies")
      .leftJoin(
        "operationsTeamCopies",
        "operationsTeamCopies.id",
        "legalEntityCopies.operationsTeamId",
      )
      .select("operationsTeamCopies.name")
      .execute();

    expect(legalEntities).toHaveLength(12);
    expect(legalEntities.every(({ name }) => name !== null)).toBe(true);
  });

  it("holds File requests Open, overdue, Completed and Cancelled, once each", async () => {
    await localSeed(db);
    const files = filesDataOf(db, await testStorage(), {
      grants: administratorGrants(),
    });

    const { entries } = await files.listEverything({
      filters: { ...noFilters, types: ["asked"] },
    });

    expect(entries.map(({ shown }) => shown[0])).toEqual([
      "open",
      "cancelled",
      "overdue",
      "completed",
    ]);
  });

  it("holds a Transfer in every status, both ways, for each kind of Counterparty, once each", async () => {
    await localSeed(db);
    await localSeed(db);

    const rows = await db
      .selectFrom("transfers")
      .select(["counterpartyType", "direction", "status"])
      .where("legalEntityId", "is not", null)
      .execute();

    const each = Object.keys(counterpartyTypes).flatMap((counterpartyType) =>
      ["out", "in"].flatMap((direction) =>
        Object.keys(transferStatuses).map((status) => ({
          counterpartyType,
          direction,
          status,
        })),
      ),
    );
    expect(rows).toHaveLength(each.length);
    expect(rows).toEqual(expect.arrayContaining(each));
    // It tells nobody of any of them.
    expect(await db.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("leaves of an Erased one only what erasing it would", async () => {
    await localSeed(db);

    const erased = await db
      .selectFrom("transfers")
      .innerJoin("transferFiles", "transferFiles.transferId", "transfers.id")
      .select([
        "transfers.id",
        "title",
        "message",
        "name",
        "sha256",
        "erasedFrom",
        "eraseReason",
      ])
      .where("status", "=", "erased")
      .execute();
    expect(erased).toHaveLength(6);
    for (const { id, ...left } of erased) {
      expect(left).toEqual({
        title: null,
        message: null,
        name: null,
        sha256: null,
        erasedFrom: "available",
        eraseReason: expect.any(String) as string,
      });
      const [sent, , last] = await db
        .selectFrom("history")
        .select(["before", "after"])
        .where("recordId", "=", id)
        .orderBy("version")
        .execute();
      expect(sent!.after).toMatchObject({
        title: null,
        files: [{ name: null }],
      });
      expect(last).toEqual({
        before: { status: "available" },
        after: { status: "erased" },
      });
    }
  });

  it("gives everyone something to do, and nothing breaks for want of a file", async () => {
    await localSeed(db);
    const storage = await testStorage();
    const member = filesDataOf(db, storage);
    const administrator = filesDataOf(db, storage, {
      grants: administratorGrants(),
    });

    const toDo = await member.readToDo();
    expect(toDo.newFiles.found).toBe(3);
    expect(toDo.expiring.found).toBe(3);
    expect(toDo.fileRequests.found).toBe(1);
    expect((await administrator.readToDo()).needTeam.found).toBe(1);
    for (const { id } of seededTransfers) {
      expect(await administrator.readTransfer(id)).toMatchObject({ id });
    }
    // Storage has none of them, so a link is all there is.
    const { id } = toDo.newFiles.entries[0]!;
    const { files } = (await member.readTransfer(id))!;
    expect(
      await member.download(
        { fileId: files[0]!.id, side: "operations_team" },
        { networkAddress: null, browser: null },
      ),
    ).toMatchObject({ ok: true });
  });

  it("puts in storage the files of those that still have theirs", async () => {
    await localSeed(db);
    const { link } = await testStorage();
    await putSeededFiles(link.bucket);

    const kept = await db
      .selectFrom("transfers")
      .innerJoin("transferFiles", "transferFiles.transferId", "transfers.id")
      .select("storageKey")
      .where("filesDeletedAt", "is", null)
      .execute();
    expect((await keysIn(link)).sort()).toEqual(
      kept.map(({ storageKey }) => storageKey).sort(),
    );
  });

  it("gives way to any Event, and never rolls one back", async () => {
    const { id } = await db
      .selectFrom("workerCopies")
      .select("id")
      .where("name", "=", "Oliver Bennett")
      .executeTakeFirstOrThrow();
    await receive(
      db,
      workerEvent(
        "Worker announced",
        workerRecord({
          id,
          name: "Oliver Bennett-Price",
          accountId: null,
          payGroupId: null,
          version: 1,
        }),
      ),
    );

    await localSeed(db);

    expect(
      await db
        .selectFrom("workerCopies")
        .select("name")
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ name: "Oliver Bennett-Price" });
  });
});
