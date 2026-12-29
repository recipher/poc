import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { policyPages } from "../test/policy-page";
import { press } from "../test/press";
import { review, row, setupPage } from "../test/policy-setup";
import { location, renderAt } from "../test/render";
import { chooseOption } from "../test/select";

// A Country's or a Region's template on a page of its own, the ways in to it
// from Policies, and the page that sets one up, started from it. The cases run
// in order: the last adds Chile's Policy and California's.

const { data, policies, open, addedPolicy } = await policyPages();
const california = "/policies/templates/US/regions/US-CA";

/** What a template sets, once its page shows. */
const sets = async (whose: string) =>
  within(
    await screen.findByRole("table", { name: `What ${whose} template sets` }),
  );
type Table = Awaited<ReturnType<typeof sets>>;
/** What the row headed `name` says, a cell each. */
const cells = (table: Table, name: string) =>
  within(table.getByRole("rowheader", { name }).closest("tr")!)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
const list = (name: string) => within(screen.getByRole("list", { name }));

describe("a Country's template", () => {
  it("says what it sets, a figure and a sentence for each Type", async () => {
    open("/policies/templates/JP");
    const table = await sets("Japan’s");

    expect(
      screen.getByRole("heading", { name: "Japan template" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The least its law gives, as of 1 Jan 2027. Version 1."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Nobody has reviewed this legally/),
    ).toBeInTheDocument();
    expect(screen.getByText(/^It holds the law’s main rules/)).toBeVisible();
    expect(cells(table, "Leave year starts")).toEqual([
      "6 months after each Worker’s Start date",
    ]);
    expect(cells(table, "Holidays")).toEqual(["Fixed"]);
    expect(cells(table, "Maternity leave")[0]).toMatch(
      /^14 weeks an Arrival, 22 for two or more children6 weeks before the birth/,
    );
    expect(cells(table, "Marriage leave")).toEqual([
      "Not set: the law gives none",
    ]);
  });

  it("opens every setting of a Type", async () => {
    open("/policies/templates/JP");
    const table = await sets("Japan’s");
    const all = table.getByRole("button", {
      name: /^All \d+ settings of Annual leave$/,
    });
    expect(table.queryByText("Carry-over")).toBeNull();
    fireEvent.click(all);

    const settings = within(
      table.getByRole("rowheader", { name: "Annual leave" }).closest("tr")!,
    );
    for (const part of ["Steps", "Carry-over", "Approval", "Backdating"]) {
      expect(settings.getByText(part)).toBeInTheDocument();
    }
    expect(settings.getByText(/14 days/)).toBeInTheDocument();
    fireEvent.click(
      settings.getByRole("button", { name: "Hide settings of Annual leave" }),
    );
    expect(settings.queryByText("Carry-over")).toBeNull();
  });

  it("says what it can't hold, what to do for each Worker, and its sources", async () => {
    open("/policies/templates/JP");
    await sets("Japan’s");

    expect(
      list("What the Policy can’t hold").getByText(/needs 80% attendance/),
    ).toBeInTheDocument();
    expect(
      list("What to do for each Worker").getByText(
        /^Has their baby after the expected date/,
      ),
    ).toBeInTheDocument();
    const [source] = list("Sources").getAllByRole("listitem");
    expect(source).toHaveTextContent(
      "Labour Standards Act: arts.39, 65 and 115 (the law itself), checked 28 Dec 2026",
    );
    expect(within(source!).getByRole("link")).toHaveAttribute(
      "href",
      "https://laws.e-gov.go.jp/law/322AC0000000049",
    );
  });

  it("gives its reason first where it needs a workaround, and not again below", async () => {
    open("/policies/templates/US");
    await sets("the United States’");
    const reason = /^The law gives one 12 weeks for illness/;
    expect(screen.getAllByText(reason)).toHaveLength(1);
    expect(
      list("What else the Policy can’t hold").queryByText(reason),
    ).toBeNull();
  });
});

describe("a Region's template", () => {
  it("says what it replaces of its Country's, and what it leaves alone", async () => {
    open(california);
    const table = await sets("California’s");

    expect(
      table.getAllByRole("columnheader").map((one) => one.textContent),
    ).toEqual(["Setting", "United States", "California"]);
    const [theirs, its] = cells(table, "Sickness");
    expect(theirs).toBe("Replaced: 60 days in any 12 months");
    expect(its).toMatch(/^40h a year/);
    expect(its).toContain(
      "Replaces the United States’ 60 days in any 12 months",
    );
    expect(cells(table, "Marriage leave")).toEqual([
      "Not set",
      expect.stringMatching(/^Left as it is: the state’s law adds nothing/),
    ]);
    expect(
      screen.getByRole("link", { name: "the United States’ template" }),
    ).toHaveAttribute("href", "/policies/templates/US");
  });
});

describe("a template's address", () => {
  it.each([
    ["/policies/templates/jp?q=ja", "/policies/templates/JP?q=ja"],
    [california.replace("US/regions/US-CA", "us/regions/us-ca"), california],
  ])("%s goes to its capitals", async (at, to) => {
    open(at);
    await screen.findByRole("table");
    expect(location()).toBe(to);
  });

  it.each([
    "/policies/templates/XX",
    "/policies/templates/XK",
    "/policies/templates/US/regions/US-XX",
    "/policies/templates/JP/regions/US-CA",
  ])("%s is Not found", async (at) => {
    open(at);
    expect(
      await screen.findByRole("heading", { name: "Not found" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["VA", "Vatican City", /The Holy See is in effect the only employer/],
    ["RW", "Rwanda", /Nobody has written a template for Rwanda/],
    ["US/regions/US-GA", "Georgia", /An employer of 25 or more/],
  ])("%s, with no template, says so and why", async (at, name, why) => {
    open(`/policies/templates/${at}`);
    expect(
      await screen.findByRole("heading", { name: `No template for ${name}` }),
    ).toBeInTheDocument();
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add Policy" })).toBeNull();
  });

  it("goes back to the table as it was", async () => {
    open("/policies/templates/JP?q=ja&open=US");
    await sets("Japan’s");
    expect(screen.getByRole("link", { name: "Templates" })).toHaveAttribute(
      "href",
      "/policies/templates?q=ja&open=US",
    );
  });

  it("is refused to a User who can't manage Policies", async () => {
    renderAt("/policies/templates/JP", data, {
      email: "someone@example.com",
      policies,
      grants: {},
    });
    expect(await screen.findByText(/permi/i)).toBeInTheDocument();
    expect(screen.queryByText(/Japan/)).toBeNull();
  });
});

describe("the ways in from Policies", () => {
  const link = (name: string) => screen.findByRole("link", { name });

  it("are at the foot of the list, and on a place with no Policy yet", async () => {
    open("/policies/JP");
    expect(await link("Browse templates")).toHaveAttribute(
      "href",
      "/policies/templates",
    );
    expect(await link("Read Japan’s template")).toHaveAttribute(
      "href",
      "/policies/templates/JP",
    );
    cleanup();
    open("/policies/RW");
    await screen.findByRole("heading", { name: "No Policy for Rwanda yet" });
    expect(screen.queryByRole("link", { name: /^Read/ })).toBeNull();
  });

  it("are in Add a Policy, once a place with a template is chosen", async () => {
    open("/policies");
    fireEvent.click(
      await screen.findByRole("button", { name: "Add a Policy" }),
    );
    const form = within(await screen.findByRole("dialog"));
    expect(form.queryByRole("link")).toBeNull();
    await chooseOption(form, "Country", "United States");
    expect(
      form.getByRole("link", { name: "Read the United States’ template" }),
    ).toHaveAttribute("href", "/policies/templates/US");
    await chooseOption(form, "State", "California");
    expect(
      form.getByRole("link", { name: "Read California’s template" }),
    ).toHaveAttribute("href", california);
    await chooseOption(form, "State", "Wyoming");
    expect(form.queryByRole("link")).toBeNull();
  });

  it("are on a Policy's Template tab", async () => {
    await addedPolicy("NZ");
    open("/policies/NZ?view=template");
    expect(await link("Read the whole template")).toHaveAttribute(
      "href",
      "/policies/templates/NZ",
    );
  });
});

describe("a template's one action", () => {
  it("opens the Policy where there's one, an empty one included", async () => {
    open("/policies/templates/NZ");
    expect(
      await screen.findByRole("link", { name: "Open Policy" }),
    ).toHaveAttribute("href", "/policies/NZ");
    expect(screen.queryByRole("link", { name: "Add Policy" })).toBeNull();
  });

  it("isn't put off by an Account's Policy there", async () => {
    await addedPolicy("US", seededAccount("Acme Construction"), "US-NY");
    open("/policies/templates/US/regions/US-NY");
    expect(
      await screen.findByRole("link", { name: "Add Policy" }),
    ).toHaveAttribute(
      "href",
      "/policies/set-up/US/regions/US-NY?from=template",
    );
  });

  it.each([
    ["CL", null, "Chile", "/policies/CL", 1],
    ["US", "US-CA", "California", "/policies/US/regions/US-CA", 2],
  ] as const)(
    "sets %s %s up from it, writing nothing until it's added",
    async (country, region, name, at, version) => {
      const there = () =>
        policies.policyAt({ country, region, accountId: null });
      open(at.replace("/policies", "/policies/templates"));
      fireEvent.click(await screen.findByRole("link", { name: "Add Policy" }));
      const page = await setupPage();

      expect(
        page.getByRole("radio", { name: new RegExp(`^${name}’s template`) }),
      ).toBeChecked();
      expect(
        row(page, "Start from").getByText(`${name}’s template`),
      ).toBeVisible();
      expect(await there()).toBeUndefined();

      await review(page);
      await press(page, "Add Policy");
      await waitFor(() => expect(location()).toBe(at));
      expect(await there()).toMatchObject({
        template: { code: region ?? country, version },
      });
    },
  );
});
