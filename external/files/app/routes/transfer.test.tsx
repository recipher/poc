import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { guardDutyMessage } from "../../scanner/guardduty-message";
import type { GuardDutyResult } from "../data/guardduty.server";
import { scanResultsHandler } from "../data/scan-results.server";
import { storedFiles } from "../data/stored-files.server";
import {
  filesDataOf,
  memberGrants,
  oliver,
  sent,
  testUser,
} from "../test/data";
import { sample, zip } from "../test/made-up";
import { renderAt } from "../test/render";
import { tagClean, testStorage } from "../test/storage";
import { meta } from "./transfer";

const db = await testDb<DB>();
const storage = await testStorage();
const id = await sent(filesDataOf(db, storage), {
  title: "November pay",
  message: "For Oliver alone",
  holding: { "payslip.pdf": "payslip" },
});

/** Ends a Transfer's Checking by what the scanner says of its file `name`. */
async function end(transferId: string, status: GuardDutyResult, name: string) {
  const { storageKey: key } = await db
    .selectFrom("transferFiles")
    .select("storageKey")
    .where("transferId", "=", transferId)
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  const { bucket } = storage.link;
  if (status === "NO_THREATS_FOUND") await tagClean(storage.link, key);
  await scanResultsHandler({
    db,
    files: storedFiles(storage.link),
    lister: { usersOf: async () => [] },
    checks: { schedule: async () => {} },
    scanAgain: async () => {},
    now: () => new Date(Date.now() + 5 * 60 * 1000),
  })(
    guardDutyMessage(
      { bucket, key },
      { status, malware: status === "THREATS_FOUND" ? "Eicar" : undefined },
    ),
  );
}

it("shows a member the Transfer, being checked", async () => {
  renderAt(`/transfers/${id}`, { db, storage });

  expect(
    await screen.findByRole("heading", { name: "November pay" }),
  ).toBeVisible();
  expect(screen.getByText("Checking")).toBeVisible();
  expect(screen.getByText("We’re checking these files")).toBeVisible();
  expect(screen.getByText("For Oliver alone")).toBeVisible();
  expect(screen.getByText("payslip.pdf")).toBeVisible();
  expect(screen.getByText("Oliver Bennett")).toBeVisible();
});

it("says that it was sent, and by whom", async () => {
  renderAt(`/transfers/${id}`, { db, storage });

  const happened = await screen.findByRole("region", { name: "What happened" });
  expect(within(happened).getByText(`Sent by ${testUser.name}`)).toBeVisible();
});

it("is titled Transfer, never by its own title", async () => {
  renderAt(`/transfers/${id}`, { db, storage });
  await screen.findByRole("heading", { name: "November pay" });

  expect(meta()).toEqual([{ title: "Transfer" }]);
});

it("shows an Administrator in no team that it exists, not its message", async () => {
  renderAt(`/transfers/${id}`, { db, storage, grants: administratorGrants() });

  expect(
    await screen.findByText(/Only members of UK Payroll Team can read/),
  ).toBeVisible();
  expect(screen.queryByText("For Oliver alone")).toBeNull();
});

it("isn't found for a member of another team", async () => {
  renderAt(`/transfers/${id}`, {
    db,
    storage,
    grants: memberGrants("Portugal Payroll Team"),
  });

  expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
});

it("says so when FGA doesn't answer, rather than Not found", async () => {
  renderAt(`/transfers/${id}`, { db, storage, unavailable: true });

  expect(await screen.findByRole("heading", { name: "503" })).toBeVisible();
});

describe("once it's Refused", () => {
  it("tells our staff which file and why, and what to do", async () => {
    const refused = await sent(filesDataOf(db, storage), {
      holding: { "good.pdf": "payslip", "bad.pdf": "other" },
    });
    await end(refused, "THREATS_FOUND", "bad.pdf");
    renderAt(`/transfers/${refused}`, { db, storage });

    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("These files weren’t accepted");
    expect(
      within(notice)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual(["bad.pdf: It contains malware. The scanner calls it Eicar."]);
    expect(notice).toHaveTextContent(
      "Oliver Bennett hasn’t received any of them",
    );
    expect(
      screen.getByRole("region", { name: "What happened" }),
    ).toHaveTextContent(/Refused$/);
  });

  it.each([
    [
      "payslip.pdf",
      sample("protected.pdf"),
      "It has a password, or is a PDF that limits printing or editing. Save it without that first.",
    ],
    [
      "contract.docx",
      sample("valid.doc"),
      "It isn’t the kind of file its name says. Save it again in the right format: renaming it isn’t enough.",
    ],
    [
      "payslips.zip",
      zip({ name: "payslip.pdf.exe" }),
      "It holds a program, a script or a file that can have macros. Take that out first.",
    ],
    [
      "inputs.zip",
      zip({ name: "a.csv" }).subarray(0, -1),
      "We couldn’t look inside it. It may be damaged, so try saving it again.",
    ],
  ])("says what Files' own check found in %s", async (name, held, why) => {
    const refused = await sent(filesDataOf(db, storage), {
      holding: { [name]: "other" },
      contents: { [name]: held },
    });
    await end(refused, "NO_THREATS_FOUND", name);
    renderAt(`/transfers/${refused}`, { db, storage });

    expect(
      within(await screen.findByRole("alert")).getByRole("listitem"),
    ).toHaveTextContent(`${name}: ${why}`);
  });

  it("isn't found for the Worker it was to", async () => {
    const refused = await sent(filesDataOf(db, storage));
    await end(refused, "THREATS_FOUND", "payslip.pdf");
    const { type, id } = oliver.counterparty;
    renderAt(`/transfers/${refused}`, {
      db,
      storage,
      grants: { [`${type}:${id}`]: ["can_view", "can_exchange_files"] },
    });

    expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
  });
});

it("says when it became Available, by nobody", async () => {
  const available = await sent(filesDataOf(db, storage));
  await end(available, "NO_THREATS_FOUND", "payslip.pdf");
  renderAt(`/transfers/${available}`, { db, storage });

  const happened = await screen.findByRole("region", { name: "What happened" });
  expect(happened).toHaveTextContent(/Available$/);
  expect(screen.queryByRole("alert")).toBeNull();
});
