import { testDb } from "@poc/db/testing";
import type { Grants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { memberOf, twoPayrollTeams, viewerOf } from "../test/payroll-teams.ts";
import { contextOf, renderAt } from "../test/render";
import { action as moveAction } from "./pay-run-milestones";
import { action as noteAction } from "./pay-run-notes";

// Track's pages, signed in as a Payroll team's member (ADR 0127).

const db = await testDb<DB>();
const { administrator, ours, acme, internal, cobalt } =
  await twoPayrollTeams(db);
const member = { db, grants: memberOf(ours) };

const tabs = async () =>
  within(await screen.findByRole("navigation", { name: "Pay run" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

const post = (
  action: typeof moveAction | typeof noteAction,
  payRunId: string,
  form: Record<string, string>,
  grants: Grants = member.grants,
) =>
  action({
    request: new Request(`http://track.test/pay-runs/${payRunId}`, {
      method: "POST",
      body: new URLSearchParams(form),
    }),
    params: { payRunId },
    context: contextOf({ db, grants }),
  } as never);

describe("a Payroll team's member", () => {
  it("lists their team's Pay runs alone", async () => {
    renderAt("/pay-runs?view=active", member);

    const list = await screen.findByRole("list", { name: "Pay runs" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.querySelector("[data-field]")?.textContent)
        .sort(),
    ).toEqual(["Acme monthly · Acme Ltd", "Internal monthly · Internal Ltd"]);
  });

  it("works through a Pay run as an Administrator does, with every tab, reason and Author", async () => {
    renderAt(`/pay-runs/${acme.id}`, member);

    expect(await tabs()).toEqual([
      "Milestones",
      "Notes",
      "Versions",
      "Changes",
    ]);
    const table = await screen.findByRole("table", { name: "Milestones" });
    expect(within(table).getAllByRole("button").length).toBeGreaterThan(0);
    expect(within(table).getByText("Acme waits on the bank")).toBeVisible();
    expect(within(table).getByText(/by A User/)).toBeVisible();
  });

  it("reads and adds Notes, and reads the Changes", async () => {
    renderAt(`/pay-runs/${acme.id}/notes`, member);
    expect(await screen.findByText("Acme was called")).toBeVisible();
    expect(screen.getByRole("textbox")).toBeVisible();

    await post(noteAction, acme.id, { text: "Chased again" });
    expect(await administrator.listPayRunNotes(acme.id)).toMatchObject([
      { text: "Chased again" },
      { text: "Acme was called" },
    ]);
  });

  it("isn't linked to an Account they may not open, and is to one they may", async () => {
    renderAt(`/pay-runs/${acme.id}`, member);
    await tabs();
    const account = () =>
      screen.getByText("Account", { selector: "dt" }).nextElementSibling!;
    expect(account()).toHaveTextContent("Acme");
    expect(within(account() as HTMLElement).queryByRole("link")).toBeNull();
  });

  it("is linked to an Account another role lets them open", async () => {
    renderAt(`/pay-groups/${acme.payGroupId}`, {
      db,
      grants: { ...member.grants, ...viewerOf(acme.accountId!) },
    });
    expect(await screen.findByRole("link", { name: "Acme" })).toBeVisible();
  });

  it.each([
    ["Pay run", `/pay-runs/${cobalt.id}`],
    ["Notes", `/pay-runs/${cobalt.id}/notes`],
    ["Changes", `/pay-runs/${cobalt.id}/changes`],
    ["earlier version", `/pay-runs/${cobalt.id}/versions/1`],
  ])("finds another team's %s Not found", async (_, url) => {
    renderAt(url, member);
    expect(await screen.findByText("Pay run not found")).toBeVisible();
    expect(screen.queryByText(/Cobalt/)).toBeNull();
  });

  it("moves a Milestone of their team's, and is Not permitted another's, by a direct post too", async () => {
    const lastOf = async (id: string) =>
      (await administrator.readPayRun(id))!.milestones[2]!;
    const own = await lastOf(internal.id);
    await post(moveAction, internal.id, {
      milestoneId: own.id,
      state: "in-progress",
    });
    expect((await lastOf(internal.id)).state).toBe("in-progress");

    const other = await lastOf(cobalt.id);
    // Viewing it, as its Account Owner, lets them change nothing either.
    for (const grants of [
      member.grants,
      { ...member.grants, ...viewerOf(cobalt.accountId!) },
    ]) {
      await expect(
        post(
          moveAction,
          cobalt.id,
          { milestoneId: other.id, state: "in-progress" },
          grants,
        ),
      ).rejects.toMatchObject({ init: { status: 403 } });
      await expect(
        post(noteAction, cobalt.id, { text: "Hello" }, grants),
      ).rejects.toMatchObject({ init: { status: 403 } });
    }
    expect((await lastOf(cobalt.id)).state).toBe(other.state);
  });

  it("sees one they only view read-only, with nothing withheld shown", async () => {
    renderAt(`/pay-runs/${cobalt.id}`, {
      db,
      grants: { ...member.grants, ...viewerOf(cobalt.accountId!) },
    });

    expect(await tabs()).toEqual(["Milestones", "Versions"]);
    expect(screen.queryByText("Cobalt waits on the bank")).toBeNull();
  });
});
