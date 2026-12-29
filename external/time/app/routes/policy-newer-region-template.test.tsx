import { newId } from "@poc/db";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { adoptable } from "../lib/country-templates/adopting";
import { templateAt } from "../lib/country-templates/index";
import type { CountryTemplate } from "../lib/country-templates/template";
import { policyPages } from "../test/policy-page";

// A Region Policy whose Region's template has a newer version (ADR 0120), as
// `policy-newer-template.test.tsx` has a Country's. California's here has
// two: the second gives a week more of Paternity leave. The cases run in
// order.

vi.mock("../lib/country-templates/us-states", async () => {
  const { second } = await versions();
  return { usStates: [second] };
});
vi.mock("../lib/country-templates/earlier/index", async () => {
  const { first } = await versions();
  return { earlierTemplates: [first] };
});

const versions = vi.hoisted(() => async () => {
  const { california } = await import("../lib/country-templates/regions/us-ca");
  /** California's at `version`, whatever it's at now, giving so much Paternity leave. */
  const at = (version: number, weeks: number): CountryTemplate => {
    const template = { ...structuredClone(california), version };
    const { paternity } = template.setup.entries;
    if (paternity === "none" || paternity.counting.per !== "arrival") {
      throw paternity;
    }
    paternity.counting.allowance = weeks;
    return template;
  };
  return { first: at(1, 12), second: at(2, 13) };
});

const { policies, open, addedPolicy } = await policyPages();
const today = "2026-12-28";
const california = "/policies/US/regions/US-CA";
const acme = seededAccount("Acme Construction");

const theirs = async () =>
  (await policies.policyAt({
    country: "US",
    region: "US-CA",
    accountId: null,
  }))!;
/** The links in the list of Policies marked as having a newer template. */
const marked = () =>
  within(screen.getByRole("navigation", { name: "Policies list" }))
    .queryAllByRole("link", { name: /newer template/ })
    .map((link) => link.getAttribute("href"));
const noNote = () =>
  expect(screen.queryByRole("region", { name: /newer version/ })).toBeNull();

describe("a Region Policy adopted from a template that has changed since", () => {
  it("says what changed, and is marked in the list, its Country's and an Account's there not", async () => {
    const { setup } = adoptable(
      templateAt("US-CA", 1)!,
      await policies.listTypes(),
      newId,
    );
    const added = await policies.addPolicyWith(
      { country: "US", region: "US-CA", accountId: null },
      setup,
      today,
    );
    expect(added).toMatchObject({
      ok: true,
      value: { template: { code: "US-CA", version: 1 } },
    });
    await addedPolicy("US", acme, "US-CA");
    open(california);

    const changed = within(
      await screen.findByRole("region", {
        name: "California’s template has a newer version",
      }),
    );
    expect(
      changed.getByText(/adopted from version 1.*version 2/),
    ).toBeInTheDocument();
    expect(
      changed.getByRole("row", { name: /^Paternity leave different/ }),
    ).toBeInTheDocument();
    expect(changed.queryByRole("row", { name: /^Maternity leave/ })).toBeNull();
    expect(marked()).toEqual([california]);
  });

  it("isn't said of its Country's Policy", async () => {
    open("/policies/US");
    await screen.findByRole("table", { name: / Policy$/ });
    noNote();
  });

  it("is hidden once marked as dealt with, here and in the list", async () => {
    const before = await theirs();
    open(california);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Mark version 2 as dealt with",
      }),
    );

    await waitFor(noNote);
    await waitFor(() => expect(marked()).toEqual([]));
    expect(await theirs()).toEqual({
      ...before,
      version: before.version + 1,
      templateDealtWith: 2,
    });
  });
});
