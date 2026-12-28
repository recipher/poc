// @vitest-environment node
// What Files refuses a Payroll provider outside the UK while it has no
// Overseas basis in force (ADR 0118), and what it still allows.
import { testDb } from "@poc/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { ukDateOf } from "../lib/file-kinds.ts";
import type { Recipient } from "../lib/sending.ts";
import type { CounterpartyRef, TransferSide } from "../lib/transfers.ts";
import { available } from "../test/checked.ts";
import {
  counterparty,
  filesDataOf,
  legalEntityId,
  ownGrants,
  person,
  sendRequest,
  teamId,
} from "../test/data.ts";
import {
  legalEntityEvent,
  legalEntityRecord,
  payrollProviderEvent,
  payrollProviderRecord,
} from "../test/events.ts";
import { declared, testStorage } from "../test/storage.ts";
import type { FilesData } from "./files.server.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const staff = filesDataOf(db, storage);

type Basis = { country: string; reviewDate: string } | null;

/** The UK's date `days` from now. */
const daysAway = (days: number) =>
  ukDateOf(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
const inForce = { country: "IE", reviewDate: daysAway(30) };

/**
 * A provider in `country` with `overseasBasis`, which runs a Legal Entity of
 * the UK team's, and one of its members.
 */
async function provider({
  country = "IE",
  kind = "external",
  overseasBasis = inForce as Basis,
} = {}) {
  let record = payrollProviderRecord({
    country,
    kind,
    overseasBasis,
  } as Parameters<typeof payrollProviderRecord>[0]);
  const legalEntity = legalEntityRecord({
    operationsTeamId: teamId("UK Payroll Team"),
    payrollProviderId: record.id,
  });
  await receive(db, payrollProviderEvent("Payroll provider added", record));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  const them: CounterpartyRef = { type: "payroll_provider", id: record.id };
  return {
    to: {
      legalEntityId: legalEntity.id,
      counterparty: them,
    } satisfies Recipient,
    from: { from: them, legalEntityId: legalEntity.id },
    member: filesDataOf(db, storage, {
      user: person("Pat"),
      grants: {
        [`payroll_provider:${record.id}`]: ["can_view", "can_exchange_files"],
      },
    }),
    /** Hears that Entities changed it. */
    async change(changes: { country?: string; overseasBasis?: Basis }) {
      record = {
        ...record,
        ...changes,
        version: record.version + 1,
      } as typeof record;
      await receive(
        db,
        payrollProviderEvent("Payroll provider changed", record),
      );
    },
  };
}

/** Moves the clock on, after which storage answers nothing. */
const at = (time: string) =>
  vi.useFakeTimers({ now: new Date(time), toFake: ["Date"] });

const download = (files: FilesData, fileId: string, side: TransferSide) =>
  files.download({ fileId, side }, { networkAddress: null, browser: null });

const refusal = { ok: false, failure: "noOverseasBasis" };

/** What the review and a link to upload by each answer. */
const asking = async (recipient: Recipient) => [
  await staff.review({ ...recipient, fileNames: [] }),
  await staff.signUpload({
    ...recipient,
    file: { name: "a.pdf", ...declared("a") },
  }),
];

/** What those and Send each answer. */
async function sending(recipient: Recipient) {
  // Uploaded for someone else, so that only the recipient can be refused.
  const { files } = await sendRequest(staff);
  return [
    ...(await asking(recipient)),
    await staff.send({ ...recipient, title: "Pay", message: "", files }),
  ];
}
const allowed = expect.objectContaining({ ok: true }) as unknown;

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("sending to a Payroll provider", () => {
  it.each<[string, Parameters<typeof provider>[0]]>([
    ["abroad with none", { overseasBasis: null }],
    [
      "of our own, abroad with none",
      { kind: "internal", country: "NL", overseasBasis: null },
    ],
    [
      "whose basis was judged for another Country",
      { country: "US", overseasBasis: inForce },
    ],
    [
      "whose review date has passed",
      { overseasBasis: { country: "IE", reviewDate: daysAway(-1) } },
    ],
  ])("is refused to one %s", async (_, parts) => {
    expect(await sending((await provider(parts)).to)).toEqual([
      refusal,
      refusal,
      refusal,
    ]);
  });

  it.each<[string, Parameters<typeof provider>[0]]>([
    ["in the UK, which needs none", { country: "GB", overseasBasis: null }],
    ["abroad with one in force", {}],
  ])("is allowed to one %s", async (_, parts) => {
    expect(await sending((await provider(parts)).to)).toEqual([
      allowed,
      allowed,
      allowed,
    ]);
  });

  it("is allowed to the end of the review date in UK time", async () => {
    const { to } = await provider({
      overseasBasis: { country: "IE", reviewDate: "2027-06-30" },
    });

    // The UK is on summer time.
    at("2027-06-30T22:59:00Z");
    expect(await asking(to)).toEqual([allowed, allowed]);
    at("2027-06-30T23:00:00Z");
    expect(await asking(to)).toEqual([refusal, refusal]);
  });

  it("isn't asked of an Account or a Worker abroad", async () => {
    for (const [name, legalEntity] of [
      ["Aoife Byrne", "Acme Construction Ireland Ltd"],
      ["Brightside Homes", "Brightside Homes, Inc."],
    ] as const) {
      expect(
        await sending({
          legalEntityId: legalEntityId(legalEntity),
          counterparty: counterparty(name),
        }),
      ).toEqual([allowed, allowed, allowed]);
    }
  });
});

describe("downloading what we sent a Payroll provider", () => {
  /** One it was sent while its basis was in force, and its only file. */
  async function received(parts?: Parameters<typeof provider>[0]) {
    const them = await provider(parts);
    const { id, files } = await available(db, storage, { recipient: them.to });
    return { ...them, id, fileId: files["payslip.pdf"]! };
  }

  /** How their page has it. */
  const shown = async (member: FilesData) =>
    (await member.listOwnTransfers("out")).transfers[0];

  it("stops while it has none in force, and opens again once it has", async () => {
    const { member, change, id, fileId } = await received();
    const { expiresOn } = (await shown(member))!;
    expect(await download(member, fileId, "counterparty")).toMatchObject({
      ok: true,
    });

    await change({ overseasBasis: null });
    expect(await download(member, fileId, "counterparty")).toEqual(refusal);
    // Still there, and still theirs to read.
    expect(await shown(member)).toMatchObject({
      id,
      status: "available",
      title: "November payslip",
      expiresOn,
      downloadable: false,
      needsOverseasBasis: true,
      downloads: [{ fileId }],
    });
    // Our staff are told why nobody there can.
    const ours = filesDataOf(db, storage);
    expect(await ours.readTransfer(id)).toMatchObject({
      needsOverseasBasis: true,
    });

    await change({ overseasBasis: inForce });
    expect(await download(member, fileId, "counterparty")).toMatchObject({
      ok: true,
    });
    expect(await shown(member)).toMatchObject({
      status: "available",
      expiresOn,
      downloadable: true,
      needsOverseasBasis: false,
    });
    expect(await ours.readTransfer(id)).toMatchObject({
      needsOverseasBasis: false,
    });
  });

  it("stops when the review date has passed in UK time, with no Event", async () => {
    const { member, id, fileId } = await received({
      overseasBasis: { country: "IE", reviewDate: "2027-06-30" },
    });
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2027-12-31" })
      .where("id", "=", id)
      .execute();

    at("2027-06-30T22:59:00Z");
    expect(await download(member, fileId, "counterparty")).toMatchObject({
      ok: true,
    });
    at("2027-06-30T23:00:00Z");
    expect(await download(member, fileId, "counterparty")).toEqual(refusal);
  });

  it("stops when it moves to a Country its basis wasn't judged for", async () => {
    const { member, change, fileId } = await received();

    await change({ country: "US" });

    expect(await download(member, fileId, "counterparty")).toEqual(refusal);
  });

  it("goes on for our own staff", async () => {
    const { change, id, fileId } = await received();
    await change({ overseasBasis: null });

    expect((await staff.readTransfer(id))!.downloadable).toBe(true);
    expect(await download(staff, fileId, "operations_team")).toMatchObject({
      ok: true,
    });
  });

  it("says that a Transfer is over before that it has no basis", async () => {
    const { member, change, id, fileId } = await received();
    await change({ overseasBasis: null });
    await db
      .updateTable("transfers")
      .set({ status: "recalled" })
      .where("id", "=", id)
      .execute();

    expect(await download(member, fileId, "counterparty")).toEqual({
      ok: false,
      failure: "unavailable",
    });
    expect(await shown(member)).toMatchObject({ needsOverseasBasis: false });
  });

  it("isn't stopped for a Worker abroad", async () => {
    const { files } = await available(db, storage, {
      recipient: {
        legalEntityId: legalEntityId("Acme Construction Ireland Ltd"),
        counterparty: counterparty("Aoife Byrne"),
      },
    });
    const aoife = filesDataOf(db, storage, {
      user: person("Aoife"),
      grants: ownGrants("Aoife Byrne"),
    });

    expect(
      await download(aoife, files["payslip.pdf"]!, "counterparty"),
    ).toMatchObject({ ok: true });
  });
});

it("a Payroll provider with none still sends to us, and each side downloads that", async () => {
  const { member, from } = await provider({ overseasBasis: null });

  const { id, files } = await available(db, storage, {
    as: member,
    recipient: from,
  });

  expect((await member.listOwnTransfers("in")).transfers).toMatchObject([
    { id, downloadable: true, needsOverseasBasis: false },
  ]);
  for (const [asked, side] of [
    [member, "counterparty"],
    [staff, "operations_team"],
  ] as const) {
    expect(await download(asked, files["payslip.pdf"]!, side)).toMatchObject({
      ok: true,
    });
  }
});
