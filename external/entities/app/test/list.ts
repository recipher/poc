import { fireEvent, screen, waitFor, within } from "@testing-library/react";

/** The rows of the shared list named `label`, once it has any. */
export async function rowsIn(label: string) {
  const list = await screen.findByRole("region", { name: label });
  return waitFor(() => {
    const rows = [...list.querySelectorAll<HTMLElement>("[data-row]")];
    if (rows.length === 0) throw new Error(`No rows in ${label}`);
    return rows;
  });
}

/** What a row says, line by line, then badge by badge. */
export const fieldsOf = (row: HTMLElement) =>
  [...row.querySelectorAll("span")]
    .filter((span) => !span.querySelector("span"))
    .map((span) => span.textContent)
    .filter(Boolean);

export const titlesIn = async (label: string) =>
  (await rowsIn(label)).map((row) => fieldsOf(row)[0]);

export const linksIn = async (label: string) =>
  (await rowsIn(label)).map((row) => within(row).getByRole("link"));

/** Opens the panel of filters, unless it's open. */
export async function openFilters() {
  if (screen.queryByRole("dialog", { name: /^Filter/ })) return;
  fireEvent.click(await screen.findByRole("button", { name: /^Filter/ }));
  await screen.findByRole("dialog", { name: /^Filter/ });
}

/** Opens the select named `filter`, and gives its options. */
export async function optionsOf(filter: string) {
  await openFilters();
  fireEvent.keyDown(await screen.findByRole("combobox", { name: filter }), {
    key: "Enter",
  });
  return screen.findAllByRole("option");
}

/** Chooses `option` in the `filter` of the panel. */
export async function pick(filter: string, option: string) {
  await optionsOf(filter);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** Turns Show Archived on or off. */
export async function toggleArchived() {
  await openFilters();
  fireEvent.click(await screen.findByRole("switch", { name: "Show Archived" }));
}

/** What the chips of the filters in use say. */
export function chips() {
  const list = screen.queryByRole("list", { name: "Filters in use" });
  return list
    ? within(list)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent)
    : [];
}

/** The Pay groups on the Schedules list, under each Legal Entity's name. */
export async function payGroupsListed() {
  const groups = new Map<string, string[]>();
  for (const row of await rowsIn("Schedules")) {
    const legalName = row.parentElement!.getAttribute("aria-label")!;
    const names = groups.get(legalName) ?? [];
    groups.set(legalName, [...names, fieldsOf(row)[0]!]);
  }
  return [...groups].map(([legalName, names]) => [legalName, ...names]);
}
