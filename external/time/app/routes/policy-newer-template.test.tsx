import { newId } from "@poc/db";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { adoptable } from "../lib/country-templates/adopting";
import { templateAt } from "../lib/country-templates/index";
import type { CountryTemplate } from "../lib/country-templates/template";
import { policyPages } from "../test/policy-page";

// A Policy whose template has a newer version (ADR 0120). Denmark's here has
// three: the second gives a day more of Annual leave and says one thing more,
// the third a week more of Paternity leave. The cases run in order.

vi.mock("../lib/country-templates/western-europe", async () => {
  const { third } = await versions();
  return { westernEurope: [third] };
});
vi.mock("../lib/country-templates/earlier/index", async () => {
  const { first, second } = await versions();
  return { earlierTemplates: [first, second] };
});

const versions = vi.hoisted(() => async () => {
  const { denmark } = await import("../lib/country-templates/countries/dk");
  /** Denmark's at `version`, whatever it's at now, giving so much of the two Types. */
  const at = (
    version: number,
    says: Pick<CountryTemplate, "lawAsOf" | "cannotHold">,
    days: number,
    weeks: number,
  ): CountryTemplate => {
    const template = { ...structuredClone(denmark), ...says, version };
    const { annual, paternity } = template.setup.entries;
    if (annual === "none" || annual.counting.per !== "leaveYear") throw annual;
    if (paternity === "none" || paternity.counting.per !== "arrival") {
      throw paternity;
    }
    // Each version had its sources checked again, which nobody is told of.
    for (const source of template.sources)
      source.checked = `202${version}-06-01`;
    annual.counting.allowance = days;
    paternity.counting.allowance = weeks;
    return template;
  };
  const fifth = "The fifth week.";
  const sixth = "The sixth week.";
  return {
    first: at(1, { lawAsOf: "2027-01-01", cannotHold: [fifth] }, 25, 2),
    second: at(2, { lawAsOf: "2027-01-01", cannotHold: [fifth, sixth] }, 26, 2),
    third: at(3, { lawAsOf: "2029-01-01", cannotHold: [fifth, sixth] }, 26, 3),
  };
});

const { policies, open, addedPolicy } = await policyPages();
const today = "2026-12-28";

/** Adds `country`'s Policy from its template at `version`. */
async function adopted(country: "DK" | "CL", version: number) {
  const { setup } = adoptable(
    templateAt(country, version)!,
    await policies.listTypes(),
    newId,
  );
  const added = await policies.addPolicyWith(
    { country, region: null, accountId: null },
    setup,
    today,
  );
  if (!added.ok) throw new Error(`${country} was refused`);
  return added.value;
}

const denmark = async () =>
  (await policies.policyAt({ country: "DK", region: null, accountId: null }))!;
const note = async () =>
  within(
    await screen.findByRole("region", {
      name: "Denmark’s template has a newer version",
    }),
  );
const noNote = () =>
  expect(screen.queryByRole("region", { name: /newer version/ })).toBeNull();
/** The page at `at`, once its grid shows. */
async function opened(at: string) {
  open(at);
  await screen.findByRole("table", { name: / Policy$/ });
}

describe("a Policy adopted from a template that has changed since", () => {
  it("says what changed from the version adopted to the newest, and changes nothing", async () => {
    const before = await adopted("DK", 1);
    await opened("/policies/DK");

    const changed = await note();
    expect(
      changed.getByText(/adopted from version 1.*version 3/),
    ).toBeInTheDocument();
    const row = (name: string) => changed.getByRole("row", { name });
    expect(row("Allowance 26 days a year 25 days a year")).toBeInTheDocument();
    expect(
      changed.getByRole("row", { name: /^Paternity leave different/ }),
    ).toBeInTheDocument();
    expect(
      changed.getAllByRole("columnheader").map((th) => th.textContent),
    ).toEqual(["Setting", "Version 3", "Version 1"]);
    expect(
      within(changed.getByRole("list", { name: "What the Policy can’t hold" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["New: The sixth week."]);
    expect(changed.getByRole("list", { name: "Its law" })).toHaveTextContent(
      "New: As of 1 Jan 2029No longer: As of 1 Jan 2027",
    );
    expect(changed.queryByRole("list", { name: "Sources" })).toBeNull();
    expect(
      changed.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["Mark version 3 as dealt with"]);
    expect(await denmark()).toEqual(before);
  });

  it("is marked in the list of Policies, and one with nothing newer isn't", async () => {
    await adopted("CL", 1);
    await addedPolicy("RW");
    await addedPolicy("DK", seededAccount("Acme Construction"));
    await opened("/policies/DK");

    const list = within(
      screen.getByRole("navigation", { name: "Policies list" }),
    );
    expect(
      list
        .getAllByRole("link", { name: /newer template/ })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/policies/DK"]);
  });

  it.each([
    "/policies/CL",
    "/policies/RW",
    `/policies/DK/${seededAccount("Acme Construction")}`,
    "/policies/default",
  ])("isn't said at %s", async (at) => {
    await opened(at);
    noNote();
  });

  it("starts from the version last dealt with, once one is", async () => {
    const { id } = await denmark();
    expect(await policies.dealWithTemplate(id, 2)).toMatchObject({ ok: true });
    await opened("/policies/DK");

    const changed = await note();
    expect(changed.getByText(/version 2 was dealt with/)).toBeInTheDocument();
    expect(changed.queryByRole("row", { name: /^Annual leave/ })).toBeNull();
    expect(
      changed.getByRole("row", { name: /^Paternity leave different/ }),
    ).toBeInTheDocument();
    expect(
      changed.queryByRole("list", { name: "What the Policy can’t hold" }),
    ).toBeNull();
  });

  it("is hidden once marked as dealt with, here and in the list, with only that changed", async () => {
    const before = await denmark();
    await opened("/policies/DK");
    fireEvent.click(
      (await note()).getByRole("button", {
        name: "Mark version 3 as dealt with",
      }),
    );

    await waitFor(noNote);
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: /newer template/ })).toBeNull(),
    );
    expect(await denmark()).toEqual({
      ...before,
      version: before.version + 1,
      templateDealtWith: 3,
    });
  });

  it("has that in the Policy's History", async () => {
    open("/policies/DK?view=changes");

    const [newest] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(newest).toHaveTextContent(/Newer template dealt with/);
    expect(newest).toHaveTextContent(/Version 2.*Version 3/);
    expect(newest).toHaveTextContent("Alice");
  });

  it("is dealt with once: again, or an earlier version from a page left open, writes nothing", async () => {
    const { id, version } = await denmark();
    for (const dealtWith of [3, 2]) {
      expect(await policies.dealWithTemplate(id, dealtWith)).toMatchObject({
        ok: true,
        value: { version, templateDealtWith: 3 },
      });
    }
  });

  it("refuses a version there isn't, and a Policy from no template", async () => {
    const { id } = await denmark();
    const none = await policies.policyAt({
      country: "RW",
      region: null,
      accountId: null,
    });
    expect(await policies.dealWithTemplate(id, 4)).toEqual({
      ok: false,
      failure: "noSuchVersion",
    });
    expect(await policies.dealWithTemplate(none!.id, 1)).toEqual({
      ok: false,
      failure: "noSuchVersion",
    });
    expect(await policies.dealWithTemplate(newId(), 3)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("starts afresh for one removed and adopted again", async () => {
    const { id, entries } = await denmark();
    const account = (await policies.policyAt({
      country: "DK",
      region: null,
      accountId: seededAccount("Acme Construction"),
    }))!;
    await policies.removePolicy(account.id);
    for (const typeId of Object.keys(entries)) {
      await policies.clearPolicyType(id, typeId, today);
    }
    await policies.setLeaveYear(id, null);
    await policies.setHolidays(id, null, today);
    expect(await policies.removePolicy(id)).toMatchObject({ ok: true });

    expect(await adopted("DK", 2)).toMatchObject({
      id,
      template: { code: "DK", version: 2 },
      templateDealtWith: null,
    });
    await opened("/policies/DK");
    expect(
      (await note()).getByText(/adopted from version 2.*version 3/),
    ).toBeInTheDocument();
  });
});
