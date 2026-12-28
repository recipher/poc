import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { available } from "../test/checked";
import {
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
  ownGrants,
  person,
} from "../test/data";
import { renderAt } from "../test/render";
import { testStorage } from "../test/storage";

// Its stage, as SST links it to every server.
const sst = vi.hoisted(() => ({ Resource: {} as Record<string, unknown> }));
vi.mock("sst", () => sst);

const db = await testDb<DB>();
const storage = await testStorage();

// The seeded File requests, one of them overdue, would need doing.
beforeAll(async () => {
  const owner = await testDb<DB>({ owner: true });
  await owner.deleteFrom("fileRequests").execute();
});

afterEach(() => {
  sst.Resource = {};
});

const warning = "This is a test system. Never send real files.";

it("is headed Files, and says when nothing needs them", async () => {
  renderAt("/", { db, storage });

  expect(await screen.findByText("Nothing needs you now.")).toBeVisible();
  expect(
    screen.getByRole("heading", { level: 1, name: "Files" }),
  ).toBeVisible();
});

it("offers Send files to an Operations team member alone", async () => {
  renderAt("/", { db, storage });
  expect(
    await screen.findByRole("link", { name: "Send files" }),
  ).toHaveAttribute("href", "/transfers/new");
});

it("offers an Administrator in no team nothing to send", async () => {
  renderAt("/", { db, storage, grants: administratorGrants() });

  await screen.findByText("Nothing needs you now.");
  expect(screen.queryByRole("link", { name: "Send files" })).toBeNull();
});

it.each(["dev", "qa", undefined])(
  "warns never to send real files on %s",
  async (stage) => {
    if (stage) sst.Resource = { App: { name: "poc-files", stage } };
    renderAt("/", { db, storage });

    expect(await screen.findByText(warning)).toBeVisible();
  },
);

it("doesn't warn on production", async () => {
  sst.Resource = { App: { name: "poc-files", stage: "production" } };
  renderAt("/", { db, storage });

  await screen.findByText("Nothing needs you now.");
  expect(screen.queryByText(warning)).toBeNull();
});

it("offers an Operations team member Ask for files too", async () => {
  renderAt("/", { db, storage });

  expect(
    await screen.findByRole("link", { name: "Ask for files" }),
  ).toHaveAttribute("href", "/requests/new");
});

it("lists what needs doing under its heading, each opening its page", async () => {
  const oliver = counterparty("Oliver Bennett");
  const { id } = await available(db, storage, {
    as: filesDataOf(db, storage, {
      user: person("Oliver"),
      grants: ownGrants("Oliver Bennett"),
    }),
    recipient: {
      from: oliver,
      legalEntityId: legalEntityId("Acme Construction Ltd"),
    },
    title: "November hours",
  });
  renderAt("/", { db, storage });

  const group = within(
    await screen.findByRole("region", { name: "New files 1" }),
  );
  expect(group.getByText("November hours")).toBeVisible();
  expect(
    group.getByRole("link", { name: "Open: November hours" }),
  ).toHaveAttribute("href", `/transfers/${id}`);
  expect(group.getByRole("link", { name: "Oliver Bennett" })).toHaveAttribute(
    "href",
    `/counterparties/worker/${oliver.id}`,
  );
});

it("lists nothing of another team's", async () => {
  renderAt("/", {
    db,
    storage,
    grants: memberGrants("Portugal Payroll Team"),
  });

  expect(await screen.findByText("Nothing needs you now.")).toBeVisible();
});

it("puts possible mistakes first, and says what each needs", async () => {
  const theirs = filesDataOf(db, storage, {
    user: person("Oliver"),
    grants: ownGrants("Oliver Bennett"),
  });
  const side = "counterparty" as const;
  const reported = await available(db, storage, { title: "Whose is it?" });
  await theirs.sayOf(reported.id, { act: "report", side, note: "" });
  const copied = await available(db, storage, { title: "Oh no" });
  await theirs.download(
    { fileId: copied.files["payslip.pdf"]!, side },
    { networkAddress: null, browser: null },
  );
  await filesDataOf(db, storage).recall(copied.id, {
    side: "operations_team",
    reason: "wrong_file",
    note: "",
  });

  const group = async () => {
    renderAt("/", { db, storage });
    return screen.findByRole("region", { name: "Possible mistakes 2" });
  };
  const listed = await group();
  expect(screen.getAllByRole("heading", { level: 2 })[0]!.textContent).toBe(
    "Possible mistakes 2",
  );
  expect(
    within(listed).getByRole("link", { name: "Answer: Whose is it?" }),
  ).toBeVisible();
  expect(listed).toHaveTextContent(
    "1 person still to confirm they deleted their copies",
  );
  cleanup();

  await theirs.sayOf(copied.id, { act: "cannotConfirm", side, note: "Oh" });
  expect(await group()).toHaveTextContent(
    "1 person can’t confirm they deleted their copies",
  );
  expect(screen.getByRole("link", { name: "See who: Oh no" })).toBeVisible();
});
