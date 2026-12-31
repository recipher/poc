import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import type { Grants } from "@poc/fga/testing";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createEntitiesData,
  entitiesDataContext,
} from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import { acme, brightside, rows, workerFixtures } from "../test/workers";
import { action as archiveLegalEntity } from "./legal-entity";
import { action as archivePayGroup } from "./legal-entity-pay-groups";
import { action as approve } from "./schedules-pay-group-schedules";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|adam", name: "Adam", email: "adam@example.com" },
  memoryPublisher(),
);
const { addLegalEntity, addPayGroup, addWorker } = workerFixtures(db, owner);

const accountTeamMember: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: [
    "can_view",
    "can_edit",
    "can_manage_members",
    "can_view_legal_entities",
  ],
};

async function theirs() {
  const id = await addLegalEntity(acme);
  const monthly = await addPayGroup(id, "Monthly");
  await addWorker("Ada Lovelace", { payGroupId: monthly });
  return { id, monthly };
}

async function employerOfRecord() {
  const id = await addLegalEntity();
  const monthly = await addPayGroup(id, "Monthly");
  const weekly = await addPayGroup(id, "Weekly");
  await addWorker("Ada Lovelace", { payGroupId: monthly });
  await addWorker("Grace Hopper", {
    payGroupId: weekly,
    accountId: brightside,
  });
  return { id, monthly, weekly };
}

async function tabs(name = "Legal entity") {
  const strip = await screen.findByRole("navigation", { name });
  return within(strip)
    .getAllByRole("link")
    .map((link) => link.textContent);
}

async function payGroupNames() {
  const list = await screen.findByRole("list", { name: "Pay groups" });
  return [...list.querySelectorAll("[data-pay-group-name]")].map(
    (name) => name.textContent,
  );
}

const expectNotPermitted = async () =>
  expect(
    await screen.findByRole("heading", { name: "Not permitted" }),
  ).toBeInTheDocument();

const expectReadOnly = () => {
  expect(
    screen.queryByRole("link", { name: /^(Edit|Add|Generate)/ }),
  ).toBeNull();
  expect(
    screen.queryByRole("button", { name: /^(Archive|Actions for|Approve)/ }),
  ).toBeNull();
};

describe("an Account team member", () => {
  it.each(["/entities", "/schedules"])(
    "lists at %s only covered Accounts' Legal Entities, and their Employers of record",
    async (path) => {
      const own = await theirs();
      const employer = await employerOfRecord();
      const other = await addLegalEntity(brightside);
      const unrelated = await addLegalEntity();
      for (const [id, listed] of [
        [own.id, true],
        [employer.id, true],
        [other, false],
        [unrelated, false],
      ] as const) {
        renderAt(`${path}?q=${id}`, data, {
          grants: accountTeamMember,
        });
        if (listed) {
          expect(
            await screen.findByRole("list", { name: "Legal Entities" }),
          ).toHaveTextContent(`Payroll ${id} Ltd`);
        } else {
          expect(await screen.findByText(/^No /)).toBeVisible();
          expect(screen.queryByText(`Payroll ${id} Ltd`)).toBeNull();
        }
        cleanup();
      }
    },
  );

  it("reads a covered Account's Legal Entity, with no Workers tab and nothing to change", async () => {
    const { id } = await theirs();
    renderAt(`/entities/${id}`, data, { grants: accountTeamMember });

    expect(await tabs()).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Holidays",
    ]);
    expect(await payGroupNames()).toEqual(["Monthly"]);
    expectReadOnly();
  });

  it("reads its Pay group's Schedules, with nothing to change", async () => {
    const { monthly } = await theirs();
    renderAt(`/schedules/${monthly}`, data, { grants: accountTeamMember });

    expect(await tabs("Pay group")).toEqual(["Schedules"]);
    expect(
      screen.getByRole("link", { name: "Pay runs in Track" }),
    ).toBeVisible();
    expectReadOnly();
  });

  it("is Not permitted the Workers of either, by their address", async () => {
    for (const { id } of [await theirs(), await employerOfRecord()]) {
      renderAt(`/entities/${id}/workers`, data, {
        grants: accountTeamMember,
      });
      await expectNotPermitted();
      expect(screen.queryByText("Ada Lovelace")).toBeNull();
      cleanup();
    }
  });

  it("reads an Employer of record's Pay groups that pay covered Accounts' Workers, in place of its Workers", async () => {
    const { id } = await employerOfRecord();
    renderAt(`/entities/${id}`, data, { grants: accountTeamMember });

    expect(await tabs()).toEqual(["Pay groups"]);
    expect(await payGroupNames()).toEqual(["Monthly"]);
    expectReadOnly();
  });

  it("goes to those Pay groups from its Supplementary cycles' address", async () => {
    const { id } = await employerOfRecord();
    renderAt(`/entities/${id}/supplementary-cycles`, data, {
      grants: accountTeamMember,
    });

    await waitFor(() => expect(location()).toBe(`/entities/${id}`));
    expect(await payGroupNames()).toEqual(["Monthly"]);
  });

  it("is Not permitted an Employer of record's Pay group that pays none of them", async () => {
    const { weekly } = await employerOfRecord();
    renderAt(`/schedules/${weekly}`, data, { grants: accountTeamMember });

    await expectNotPermitted();
  });

  it("is refused every change to what they see", async () => {
    const { id, monthly } = await theirs();
    const submit = (
      action: (args: never) => unknown,
      params: Record<string, string>,
      form: Record<string, string>,
    ) => {
      const context = new RouterContextProvider();
      context.set(entitiesDataContext, data);
      withFga(context, accountTeamMember);
      const url = new URL("http://entities.poc.localhost/");
      const request = new Request(url, {
        method: "POST",
        body: new URLSearchParams(form),
      });
      return (action as (args: unknown) => Promise<unknown>)({
        request,
        url,
        params,
        context,
      });
    };

    for (const refused of [
      () => submit(archiveLegalEntity, { id }, { intent: "archive" }),
      () =>
        submit(
          archivePayGroup,
          { id },
          { intent: "archive", payGroupId: monthly },
        ),
      () => submit(approve, { payGroupId: monthly }, { intent: "approve" }),
    ]) {
      await expect(refused()).rejects.toMatchObject({ init: { status: 403 } });
    }
    expect(await data.findLegalEntity(id)).toMatchObject({ archived: false });
  });
});

describe("an Account team member who is also a Payroll manager of another Account", () => {
  const both: Grants = {
    ...accountTeamMember,
    [`account:${brightside}`]: [
      "can_view",
      "can_view_legal_entities",
      "can_view_paid_workers",
    ],
  };

  it("sees only the Workers of the Account they're a Payroll manager of", async () => {
    const { id } = await employerOfRecord();
    renderAt(`/entities/${id}/workers`, data, { grants: both });

    expect(await rows()).toEqual([
      ["Grace Hopper", "Weekly · Brightside Homes"],
    ]);
  });

  it("opens an Employer of record at its Pay groups, both Accounts' own, beside those Workers", async () => {
    const { id } = await employerOfRecord();
    renderAt(`/entities/${id}`, data, { grants: both });

    expect(await tabs()).toEqual(["Pay groups", "Workers"]);
    expect(await payGroupNames()).toEqual(["Monthly", "Weekly"]);
    expect(location()).toBe(`/entities/${id}`);
    expectReadOnly();
  });

  it("is still Not permitted the Workers of a covered Account's Legal Entity", async () => {
    const { id } = await theirs();
    renderAt(`/entities/${id}/workers`, data, { grants: both });

    await expectNotPermitted();
  });
});
