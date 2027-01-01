import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { openFilters } from "../test/list";
import { policyPages } from "../test/policy-page";
import { contextOf, location, renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { loader } from "./templates";

// The table of every Country and Region template (ADR 0120). The Policies there
// are: the seed's none, then the United States' and California's, empty.

const { data, policies, open, addedPolicy } = await policyPages();
await addedPolicy("US");
await addedPolicy("US", null, "US-CA");

async function table(search = "") {
  open(`/policies/templates${search}`);
  return within(await screen.findByRole("table", { name: "Templates" }));
}
type Table = Awaited<ReturnType<typeof table>>;

/** The row headed by the link or name `name`. */
const row = (shown: Table, name: string) =>
  shown.getByRole("rowheader", { name: new RegExp(`^${name}`) }).closest("tr")!;
/** What `name`'s row says, a cell each, after its name. */
const cells = (shown: Table, name: string) =>
  within(row(shown, name))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
const names = (shown: Table) =>
  shown
    .getAllByRole("rowheader")
    .map((header) => within(header).queryByRole("link")?.textContent);

describe("the table of templates", () => {
  it("lists every Country's by name, with its figures, grade and Policy", async () => {
    const shown = await table();

    expect(names(shown)).toHaveLength(152);
    expect(names(shown).slice(0, 2)).toEqual(["Afghanistan", "Albania"]);
    expect(cells(shown, "Japan")).toEqual([
      "10+ days",
      "Not counted",
      "14 weeks, 22 for twins",
      "4 weeks",
      "–",
      "–",
      "Fits",
      "None",
    ]);
    expect(cells(shown, "United States").slice(-2)).toEqual([
      "Workaround",
      "Open",
    ]);
    expect(
      within(row(shown, "United States")).getByRole("link", {
        name: "Open the United States’ Policy",
      }),
    ).toHaveAttribute("href", "/policies/US");
  });

  it("says once, above it, the date the law is as of, and that nobody reviewed it", async () => {
    await table();
    expect(
      screen.getByText(/152 Countries and 110 of their Regions.*1 Jan 2027/),
    ).toHaveTextContent(/2 have a Policy.*96 need a workaround.*Nobody has/);
  });

  it("opens a Country's Regions under it, and keeps them in the address", async () => {
    const shown = await table();
    expect(shown.queryByRole("link", { name: "California" })).toBeNull();
    fireEvent.click(
      within(row(shown, "United States")).getByRole("button", {
        name: /^31 with law of their own/,
      }),
    );

    await shown.findByRole("link", { name: "California" });
    expect(cells(shown, "California")).toEqual([
      "As Country",
      "40h",
      "30 weeks",
      "12 weeks",
      "By Case",
      "As Country",
      "Workaround",
      "Open",
    ]);
    await waitFor(() => expect(location()).toBe("/policies/templates?open=US"));
    expect(shown.getByRole("link", { name: "California" })).toHaveAttribute(
      "href",
      "/policies/templates/US/regions/US-CA?open=US",
    );

    fireEvent.click(
      within(row(shown, "United States")).getByRole("button", {
        name: /^31 with law/,
      }),
    );
    await waitFor(() => expect(location()).toBe("/policies/templates"));
    expect(shown.queryByRole("link", { name: "California" })).toBeNull();
  });

  it("is searched by name, a Country staying while a Region of it matches", async () => {
    const shown = await table();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search templates" }),
      { target: { value: "californ" } },
    );

    await waitFor(() =>
      expect(names(shown)).toEqual(["United States", "California"]),
    );
    await waitFor(() =>
      expect(location()).toBe("/policies/templates?q=californ"),
    );
  });

  it("is filtered by grade and by whether there's a Policy", async () => {
    const shown = await table("?q=canada");
    // Canada's own fits, and stays for the 11 of its Regions that don't.
    await chooseOption(await openFilters(), "Grade", "Workaround");
    await waitFor(() => expect(names(shown)).toHaveLength(12));
    expect(names(shown)).not.toContain("Nunavut");
    expect(names(shown)[0]).toBe("Canada");

    await chooseOption(await openFilters(), "Policy", "Has a Policy");
    expect(await screen.findByText("No templates match")).toBeInTheDocument();
    expect(
      screen.getByText(
        "You searched for “canada”, with these filters: Workaround, Has a Policy.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    await waitFor(() =>
      expect(location()).toBe(
        "/policies/templates?q=canada&grade=workaround&policy=yes",
      ),
    );
  });

  it("shows those with a Policy, an empty one included", async () => {
    expect(names(await table("?policy=yes"))).toEqual([
      "United States",
      "California",
    ]);
  });

  it("shows the places looked at that have no template, and why, once asked", async () => {
    const shown = await table();
    const all = names(shown).length;
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /^Show the 3 Countries and 28 Regions/,
      }),
    );

    await shown.findByText(/The Holy See is in effect the only employer/);
    expect(names(shown)).toHaveLength(all + 31);
    expect(cells(shown, "Kosovo")[0]).toMatch(/^No template.*leaves it out/);
    expect(cells(shown, "Idaho")[0]).toMatch(/found no law of its own/);
    expect(cells(shown, "Georgia, United States")[0]).toMatch(
      /employer of 25 or more/,
    );
  });

  it("is sent no more of a template than its row shows", async () => {
    const sent = JSON.stringify(
      await loader({
        context: contextOf(data, { email: "alice@example.com", policies }),
      } as unknown as Parameters<typeof loader>[0]),
    );
    expect(sent).not.toMatch(/cannotHold|sources|https:/);
  });

  it("is refused to a User who can't manage Policies", async () => {
    renderAt("/policies/templates", data, {
      email: "someone@example.com",
      policies,
      grants: {},
    });
    expect(await screen.findByText(/permi/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
