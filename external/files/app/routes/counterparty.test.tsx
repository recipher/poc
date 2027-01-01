import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  counterparty,
  filesDataOf,
  legalEntityId,
  ownGrants,
  person,
  sent,
} from "../test/data";
import { location, renderAt } from "../test/render";
import { testStorage } from "../test/storage";
import { meta } from "./counterparty";

const db = await testDb<DB>();
const storage = await testStorage();
const staff = { db, storage };
const administrator = { ...staff, grants: administratorGrants() };
const files = filesDataOf(db, storage);
const oliver = counterparty("Oliver Bennett");
const path = `/counterparties/worker/${oliver.id}`;

it("is never titled by whose it is", () => {
  expect(meta()).toEqual([{ title: "Counterparty" }]);
});

it("shows who can open files and everything exchanged", async () => {
  await sent(files, { title: "November payslip" });
  renderAt(path, staff);

  expect(
    await screen.findByRole("heading", { name: "Oliver Bennett" }),
  ).toBeVisible();
  expect(
    within(
      screen.getByRole("region", { name: "Who can open files" }),
    ).getByText("Worker"),
  ).toBeVisible();
  expect(
    within(
      screen.getByRole("table", { name: "Everything exchanged" }),
    ).getByRole("link", { name: "November payslip" }),
  ).toBeVisible();
});

it.each([
  ["Send files", "/transfers/new"],
  ["Ask for files", "/requests/new"],
])("%s from it has the recipient filled in", async (name, form) => {
  await sent(files);
  renderAt(path, staff);
  fireEvent.click(await screen.findByRole("link", { name }));

  expect(
    await screen.findByRole("radio", { name: /^Oliver Bennett/ }),
  ).toBeChecked();
  expect(
    screen.getByRole("combobox", { name: "Legal Entity" }),
  ).toHaveTextContent("Acme Construction Ltd");
  expect(location()).toContain(form);
});

it("says when nobody there can open files, and starts nothing with a Payroll provider like that", async () => {
  // Seeded, a File request of it.
  const { id } = counterparty("Northgate Payroll Services");
  renderAt(`/counterparties/payroll_provider/${id}`, {
    ...staff,
    openers: { [`payroll_provider:${id}`]: [] },
  });

  expect(
    await screen.findByText("Nobody there can open files yet"),
  ).toBeVisible();
  expect(screen.queryByRole("link", { name: "Send files" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Send files" })).toBeNull();
});

it("links names to other Apps for Administrators only", async () => {
  const id = await sent(files);
  const links = async (at: string, as: typeof staff, names: string[]) => {
    renderAt(at, as);
    await screen.findByRole("heading", { level: 2 });
    const linked = names.filter((name) =>
      screen
        .queryAllByRole("link", { name })
        .some((link) => !link.getAttribute("href")?.startsWith("/count")),
    );
    cleanup();
    return linked;
  };
  const names = ["Acme Construction Ltd", "UK Payroll Team"];

  expect(await links(path, administrator, ["Oliver Bennett"])).toEqual([
    "Oliver Bennett",
  ]);
  expect(await links(path, staff, ["Oliver Bennett"])).toEqual([]);
  expect(await links(`/transfers/${id}`, administrator, names)).toEqual(names);
  expect(await links(`/transfers/${id}`, staff, names)).toEqual([]);
});

it.each([
  ["a type there isn't", `/counterparties/client/${oliver.id}`],
  [
    "one nothing was exchanged with",
    `/counterparties/account/${legalEntityId("Recipher Ltd")}`,
  ],
])("isn't there for %s", async (_, at) => {
  renderAt(at, staff);

  expect(
    await screen.findByRole("heading", { name: "Counterparty not found" }),
  ).toBeVisible();
});

it("isn't there for the Counterparty itself", async () => {
  await sent(files);
  renderAt(path, {
    ...staff,
    user: person("Oliver"),
    grants: ownGrants("Oliver Bennett"),
  });

  expect(
    await screen.findByRole("heading", { name: "Counterparty not found" }),
  ).toBeVisible();
});
