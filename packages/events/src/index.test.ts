import { describe, expect, it } from "vitest";

import {
  accountDetail,
  accountDetailTypes,
  accountFields,
  accountSource,
  detailSchemas,
  eventKind,
  workerDetail,
  workerDetailTypes,
  workerFields,
  workerSource,
} from "./index.ts";

const by = { id: "auth0|alice", name: "Alice Admin", email: "alice@x.test" };

const account = {
  id: "01KH00000000000000000000A1",
  name: "Acme Construction",
  owner: "Priya Shah",
  country: "GB",
  plan: "Enterprise",
  status: "Active",
  customerSince: "2021-03-14",
  seats: 120,
  archived: false,
  version: 2,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const worker = {
  id: "01KH00000000000000000000W1",
  name: "Sanne de Vries",
  role: "Electrician",
  location: "Utrecht",
  status: "Active",
  email: "sanne@x.test",
  country: "NL",
  startDate: "2024-02-29",
  accountId: null,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe("an Account Event's detail", () => {
  it("accepts the full record with its id and Author", () => {
    const detail = { id: "01KH00000000000000000000E1", by, account };
    expect(accountDetail.parse(detail)).toEqual(detail);
  });

  it("strips fields it doesn't know, so a newer publisher's still parse", () => {
    const parsed = accountDetail.parse({
      id: "01KH00000000000000000000E1",
      by: { ...by, roles: ["Administrator"] },
      account: { ...account, createdBy: by, colour: "red" },
      later: true,
    });
    expect(parsed).toEqual({ id: "01KH00000000000000000000E1", by, account });
  });

  it("refuses a detail missing part of its record", () => {
    const withoutVersion: Partial<typeof account> = { ...account };
    delete withoutVersion.version;
    expect(
      accountDetail.safeParse({
        id: "01KH00000000000000000000E1",
        by,
        account: withoutVersion,
      }).success,
    ).toBe(false);
  });

  it("accepts an Account with or without its owner and Owner email", () => {
    const { owner, ...withoutOwner } = account;
    for (const record of [
      { ...account, ownerEmail: "priya@x.test" },
      { ...withoutOwner, ownerEmail: "priya@x.test" },
      { ...account, owner: "", ownerEmail: "priya@x.test" },
      { ...account, ownerEmail: null },
      withoutOwner,
      { ...account, owner },
    ]) {
      const detail = { id: "01KH00000000000000000000E1", by, account: record };
      expect(accountDetail.parse(detail)).toEqual(detail);
    }
  });

  it("accepts a detail with or without the changed fields' before", () => {
    const changed = {
      id: "01KH00000000000000000000E1",
      by,
      account,
      before: { name: "Acme Ltd", seats: 100, ownerEmail: null },
    };
    expect(accountDetail.parse(changed)).toEqual(changed);
    const added = { id: "01KH00000000000000000000E1", by, account };
    expect(accountDetail.parse(added)).toEqual(added);
  });

  it("refuses an id that isn't a ULID", () => {
    expect(accountDetail.safeParse({ id: "e1", by, account }).success).toBe(
      false,
    );
  });
});

describe("a Worker Event's detail", () => {
  it("accepts the full record, with or without an Account", () => {
    const detail = { id: "01KH00000000000000000000E2", by, worker };
    expect(workerDetail.parse(detail)).toEqual(detail);
    const assigned = {
      ...detail,
      worker: { ...worker, accountId: account.id },
    };
    expect(workerDetail.parse(assigned)).toEqual(assigned);
  });

  it("accepts a detail with or without the changed fields' before", () => {
    const changed = {
      id: "01KH00000000000000000000E2",
      by,
      worker,
      before: { role: "Plumber", accountId: account.id },
    };
    expect(workerDetail.parse(changed)).toEqual(changed);
    const added = { id: "01KH00000000000000000000E2", by, worker };
    expect(workerDetail.parse(added)).toEqual(added);
  });

  it("strips fields it doesn't know", () => {
    expect(
      workerDetail.parse({
        id: "01KH00000000000000000000E2",
        by,
        worker: { ...worker, createdAt: "2026-01-01T00:00:00Z" },
      }),
    ).toEqual({ id: "01KH00000000000000000000E2", by, worker });
  });
});

describe("the detail-types", () => {
  it("names four for each source, each with its detail's schema", () => {
    expect(accountSource).toBe("poc.account");
    expect(workerSource).toBe("poc.worker");
    expect(Object.values(accountDetailTypes)).toEqual([
      "Account added",
      "Account changed",
      "Account archived",
      "Account restored",
    ]);
    expect(Object.values(workerDetailTypes)).toEqual([
      "Worker added",
      "Worker changed",
      "Worker archived",
      "Worker restored",
    ]);
    expect(detailSchemas["Account restored"]).toEqual({
      source: "poc.account",
      schema: accountDetail,
    });
    expect(detailSchemas["Worker added"]).toEqual({
      source: "poc.worker",
      schema: workerDetail,
    });
    expect(Object.keys(detailSchemas)).toHaveLength(8);
  });
});

describe("the field labels", () => {
  it("label a Worker's changeable fields as its form does, in form order", () => {
    expect(Object.entries(workerFields)).toEqual([
      ["name", "Name"],
      ["role", "Role"],
      ["accountId", "Account"],
      ["location", "Location"],
      ["status", "Status"],
      ["country", "Country"],
      ["email", "Email"],
      ["startDate", "Start date"],
    ]);
  });

  it("label an Account's changeable fields as its form does, in form order", () => {
    expect(Object.entries(accountFields)).toEqual([
      ["name", "Name"],
      ["ownerEmail", "Owner email"],
      ["plan", "Plan"],
      ["status", "Status"],
      ["country", "Country"],
      ["customerSince", "Customer since"],
      ["seats", "Seats"],
    ]);
  });

  it("never label the bookkeeping fields", () => {
    for (const fields of [workerFields, accountFields]) {
      for (const bookkeeping of [
        "archived",
        "version",
        "updatedAt",
        "updatedBy",
      ]) {
        expect(fields).not.toHaveProperty(bookkeeping);
      }
    }
  });
});

describe("eventKind", () => {
  it("is what happened, from the detail-type", () => {
    const detail = accountDetail.parse({
      id: "01KH0000000000000000000EA1",
      by,
      account,
    });
    expect(
      eventKind({
        source: accountSource,
        detailType: "Account archived",
        detail,
      }),
    ).toBe("archived");
    expect(
      eventKind({ source: accountSource, detailType: "Account added", detail }),
    ).toBe("added");
  });
});
