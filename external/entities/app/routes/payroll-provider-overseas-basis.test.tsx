import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { formatDate } from "@poc/ui/lib/date";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { overseasBasisMessages as messages } from "../lib/overseas-basis";
import { addDays } from "../lib/schedules/days";
import { monthsAfter, todayInUk } from "../lib/uk-days";
import { renderAt } from "../test/render";
import { networkFailure } from "../test/server-action";

// The tests add Payroll providers, so they get their own database.
const db = await testDb<DB>();
const dataOn = (today: string) =>
  createEntitiesData(
    db,
    { id: "auth0|alice", name: "Alice", email: "alice@ours.test" },
    memoryPublisher<EntitiesEvent>(),
    { ownDomains: ["ours.test"], today: () => today },
  );
const today = todayInUk();
const data = dataOn(today);

async function providerIn(country: Country = "IE") {
  const input = {
    name: `Payroll ${newId()}`,
    kind: "external",
    country,
    region: null,
  } as const;
  const added = await data.addPayrollProvider(input);
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  return {
    id,
    input,
    name: input.name,
    url: `/providers/${id}/overseas-basis`,
  };
}

const reviewDate = addDays(today, 100);
const basis = {
  kind: "idta",
  reference: "DPA-14",
  note: "Agreed by the DPO",
  country: "IE",
  reviewDate,
} as const;

const form = () => screen.findByRole("form", { name: "Overseas basis" });
const saveIt = () =>
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  // The list beside the page has a Country filter of its own.
  const select = within(
    screen.getByRole("region", { name: "Selected payroll provider" }),
  ).getByLabelText(label);
  fireEvent.click(select);
  fireEvent.keyDown(select, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

describe("a Payroll provider's Overseas basis tab", () => {
  it("says files can't be sent while there's none, and records one, asking for what its kind needs", async () => {
    const { id, name, url } = await providerIn();
    renderAt(url, data);
    await form();
    expect(
      screen.getByText(
        "None is recorded, so files can’t be sent to this payroll provider.",
      ),
    ).toBeVisible();

    saveIt();
    expect(await screen.findByText(messages.kind)).toBeVisible();
    expect(screen.getByText(messages.reviewDate)).toBeVisible();

    await choose("Legal ground", "Other");
    saveIt();
    expect(await screen.findByText(messages.note)).toBeVisible();
    expect(screen.getByText(messages.reference)).toBeVisible();

    await choose("Legal ground", "Adequacy regulations");
    expect(screen.getByLabelText("Reference (optional)")).toBeVisible();
    fireEvent.click(screen.getByLabelText("Review date"));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: /^Today/,
      }),
    );
    saveIt();

    expect(
      await screen.findByText(`Saved the overseas basis of ${name}`),
    ).toBeVisible();
    expect(
      await screen.findByText(
        `In force until the end of ${formatDate(today)}.`,
      ),
    ).toBeVisible();
    expect(await data.findOverseasBasis(id)).toEqual({
      kind: "adequacy",
      reference: null,
      note: null,
      country: "IE",
      reviewDate: today,
    });
    expect(
      screen.getByRole("article").querySelector("header"),
    ).toHaveTextContent(`Overseas basisUntil ${formatDate(today)}`);
  });

  it("is removed once confirmed, and its Changes show both", async () => {
    const { id, name, url } = await providerIn();
    await data.recordOverseasBasis(id, basis);
    renderAt(url, data);

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove overseas basis" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(`Files can’t be sent to ${name}`);
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(
      await screen.findByText(`Removed the overseas basis of ${name}`),
    ).toBeVisible();
    await screen.findByText(/^None is recorded/);
    expect(await data.findOverseasBasis(id)).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [removed, recorded] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    const shown = `UK international data transfer agreement, for Ireland, until ${formatDate(reviewDate)}Reference: DPA-14Note: Agreed by the DPO`;
    expect(removed).toHaveTextContent(`${shown} → None`);
    expect(recorded).toHaveTextContent(`None → ${shown}`);
  });

  it("says when it ended, keeping it to record again with a new date", async () => {
    const { id, url } = await providerIn();
    const then = monthsAfter(today, -6);
    const ended = addDays(today, -1);
    await dataOn(then).recordOverseasBasis(id, { ...basis, reviewDate: ended });
    renderAt(url, data);

    expect(
      await screen.findByText(
        `It ended after ${formatDate(ended)}, so files can’t be sent to this payroll provider.`,
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Reference")).toHaveValue("DPA-14");
    saveIt();
    expect(await screen.findByText(messages.reviewDateRange)).toBeVisible();
  });

  it("isn't there for one in the UK, whose address says it needs none", async () => {
    const { url } = await providerIn("GB");
    renderAt(url, data);

    expect(
      await screen.findByText(/is in the UK, so it needs no overseas basis/),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Overseas basis" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("form", { name: "Overseas basis" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only on an Archived one", async () => {
    const { id, url } = await providerIn();
    await data.recordOverseasBasis(id, basis);
    await data.archivePayrollProvider(id);
    renderAt(url, data);

    expect(await screen.findByText("DPA-14")).toBeVisible();
    expect(
      screen.queryByRole("form", { name: "Overseas basis" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove overseas basis" }),
    ).not.toBeInTheDocument();
  });

  it("isn't recorded for a Country chosen since it opened, saying so", async () => {
    const { id, input, name, url } = await providerIn();
    await data.recordOverseasBasis(id, basis);
    renderAt(url, data);
    await form();
    await data.editPayrollProvider(id, { ...input, country: "DE" });

    saveIt();

    expect(
      await screen.findByText(
        `Couldn’t change the overseas basis of ${name}: its country has changed`,
      ),
    ).toBeVisible();
    expect(await data.findOverseasBasis(id)).toBeNull();
  });

  it("keeps what was typed if the save fails", async () => {
    const { id, name, url } = await providerIn();
    await data.recordOverseasBasis(id, basis);
    renderAt(url, data, { server: networkFailure });
    await form();
    fireEvent.change(screen.getByLabelText("Reference"), {
      target: { value: "DPA-15" },
    });

    saveIt();

    expect(
      await screen.findByText(
        `Couldn’t save the overseas basis of ${name}: something went wrong. Try again.`,
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Reference")).toHaveValue("DPA-15");
  });
});

describe("a Payroll provider's Edit", () => {
  const warning =
    /^Changing the country removes the overseas basis, which was recorded for Ireland/;

  it("says a new Country removes the basis before it does", async () => {
    const { id } = await providerIn();
    await data.recordOverseasBasis(id, basis);
    renderAt(`/providers/${id}/edit`, data);
    await screen.findByRole("heading", { name: /^Edit/ });
    expect(screen.queryByText(warning)).not.toBeInTheDocument();

    await choose("Country", "Germany");

    expect(await screen.findByText(warning)).toBeVisible();
    expect(await data.findOverseasBasis(id)).not.toBeNull();
    saveIt();
    await waitFor(async () =>
      expect(await data.findOverseasBasis(id)).toBeNull(),
    );
  });

  it("says nothing of one with none", async () => {
    const { id } = await providerIn();
    renderAt(`/providers/${id}/edit`, data);
    await screen.findByRole("heading", { name: /^Edit/ });

    await choose("Country", "Germany");

    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });
});
