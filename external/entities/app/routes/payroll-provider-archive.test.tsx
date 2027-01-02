import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { networkFailure, serverError } from "@poc/ui/react-router.testing";
import { expectNoToast, findToast, queryToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import { fieldsOf as fieldsOfRow } from "../test/list";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";

afterEach(async () => {
  await owner
    .updateTable("payrollProviders")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
});

const pane = () =>
  screen.getByRole("region", { name: "Selected Payroll provider" });

const header = () =>
  within(pane()).getByRole("heading", { level: 2 }).closest("header")!;

async function listed() {
  const column = await screen.findByRole("region", {
    name: "Payroll providers",
  });
  return within(column)
    .queryAllByRole("listitem")
    .map((row) => fieldsOfRow(row)[0]);
}

async function archive() {
  fireEvent.click(within(header()).getByRole("button", { name: "Archive" }));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Archive",
    }),
  );
}

function fieldsOf(change: HTMLElement) {
  const fields = change.querySelector('dl[aria-label="Fields"]')!;
  return Object.fromEntries(
    [...fields.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

describe("a Payroll provider's page", () => {
  it("has Edit, keeping the query, and Archive", async () => {
    renderAt(`/providers/${recipherPayroll}?q=recipher`, data);
    await screen.findByRole("heading", { level: 2, name: "Recipher Payroll" });

    expect(within(pane()).getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/providers/${recipherPayroll}/edit?q=recipher`,
    );
    expect(
      within(header()).getByRole("button", { name: "Archive" }),
    ).toBeInTheDocument();
    expect(
      within(header()).queryByRole("button", { name: "Restore" }),
    ).not.toBeInTheDocument();
  });

  it("has only Restore once Archived", async () => {
    await data.archivePayrollProvider(recipherPayroll);
    renderAt(`/providers/${recipherPayroll}`, data);
    await screen.findByRole("heading", { level: 2, name: "Recipher Payroll" });

    expect(
      within(header()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(
      within(pane()).queryByRole("link", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      within(header()).queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
  });

  it("shows no toast when its address is opened", async () => {
    renderAt(`/providers/${recipherPayroll}`, data);
    await screen.findByRole("heading", { level: 2, name: "Recipher Payroll" });

    await expectNoToast();
  });
});

describe("archiving a Payroll provider", () => {
  it("asks to confirm, then shows it Archived and gone from the list, keeping the query, with a toast", async () => {
    renderAt(`/providers/${recipherPayroll}?q=recipher`, data);
    await screen.findByRole("heading", { level: 2, name: "Recipher Payroll" });
    expect(await listed()).toContain("Recipher Payroll");

    fireEvent.click(within(header()).getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Recipher Payroll?",
    });
    expect(dialog).toHaveTextContent(
      /It has no members\. \d+ Legal Entities still use it: it stays on them and their Pay groups\. It can’t be newly chosen\. Restoring it brings back memberships that haven’t ended\. To restore it, turn on Show Archived under Filter\./,
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(within(header()).queryByText("Archived")).not.toBeInTheDocument();

    await archive();

    expect(await findToast("status")).toHaveTextContent(
      "Archived Recipher Payroll",
    );
    await waitFor(() =>
      expect(within(header()).getByText("Archived")).toBeInTheDocument(),
    );
    expect(
      within(header()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect(await listed()).not.toContain("Recipher Payroll"),
    );
    expect(location()).toBe(`/providers/${recipherPayroll}?q=recipher`);
  });

  it("shows a toast when Archived from its Changes, then its page's Used by, keeping only the list's query, and its Changes say Archived", async () => {
    renderAt(
      `/providers/${recipherPayroll}/changes?q=recipher&changes-page=1`,
      data,
    );
    await screen.findByRole("heading", { level: 2, name: "Recipher Payroll" });

    await archive();

    expect(await findToast("status")).toHaveTextContent(
      "Archived Recipher Payroll",
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await within(header()).findByText("Archived")).toBeInTheDocument();
    await waitFor(() =>
      expect(location()).toBe(`/providers/${recipherPayroll}?q=recipher`),
    );
    expect(
      within(pane()).getByRole("link", { name: "Used by" }),
    ).toHaveAttribute("aria-current", "page");

    fireEvent.click(within(pane()).getByRole("link", { name: "Changes" }));
    const [archived] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(archived).toHaveTextContent(/^Archived\s*Alice/);
    expect(fieldsOf(archived!)).toEqual({ Archived: "No → Yes" });
  });
});

describe("restoring a Payroll provider", () => {
  it("restores it without asking, back into the list, with a toast, and its Changes say so", async () => {
    await data.archivePayrollProvider(recipherPayroll);
    renderAt(`/providers/${recipherPayroll}?q=recipher`, data);
    await screen.findByRole("heading", { level: 2, name: "Recipher Payroll" });

    fireEvent.click(within(header()).getByRole("button", { name: "Restore" }));

    expect(await findToast("status")).toHaveTextContent(
      "Restored Recipher Payroll",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(header()).queryByText("Archived")).not.toBeInTheDocument(),
    );
    expect(
      within(header()).getByRole("button", { name: "Archive" }),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect(await listed()).toContain("Recipher Payroll"),
    );

    fireEvent.click(within(pane()).getByRole("link", { name: "Changes" }));
    const [restored] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(restored).toHaveTextContent(/^Restored\s*Alice/);
    expect(fieldsOf(restored!)).toEqual({ Archived: "Yes → No" });
  });
});

describe("a Payroll provider's Archive or restore that fails unexpectedly", () => {
  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps an Archive's dialog open when %s, saying so, to try again",
    async (_, server) => {
      renderAt(`/providers/${recipherPayroll}`, data, { server });
      await screen.findByRole("heading", {
        level: 2,
        name: "Recipher Payroll",
      });

      await archive();

      const dialog = screen.getByRole("dialog");
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Couldn’t archive Recipher Payroll: something went wrong. Try again.",
      );
      expect(queryToast("status")).not.toBeInTheDocument();
      expect(queryToast("alert")).not.toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(within(header()).queryByText("Archived")).not.toBeInTheDocument();
    },
  );

  it("keeps a restore's page as it was when the server fails, with an error toast", async () => {
    await data.archivePayrollProvider(recipherPayroll);
    renderAt(`/providers/${recipherPayroll}`, data, { server: serverError });
    await screen.findByRole("heading", { level: 2, name: "Recipher Payroll" });

    fireEvent.click(within(header()).getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Recipher Payroll: something went wrong. Try again.",
    );
    expect(queryToast("status")).not.toBeInTheDocument();
    expect(within(header()).getByText("Archived")).toBeInTheDocument();
  });
});
