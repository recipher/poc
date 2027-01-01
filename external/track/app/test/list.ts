import { fireEvent, screen, waitFor, within } from "@testing-library/react";

/** The rows of the shared list named `label`, once it has any. */
export async function rowsIn(label: "Pay runs" | "Pay groups") {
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
    .map((span) => span.textContent);

export const titlesIn = async (label: "Pay runs" | "Pay groups") =>
  (await rowsIn(label)).map((row) => fieldsOf(row)[0]);

export const linksIn = async (label: "Pay runs" | "Pay groups") =>
  (await rowsIn(label)).map((row) => within(row).getByRole("link"));

/** Opens the panel of filters, unless it's open. */
export async function openFilters() {
  if (screen.queryByRole("dialog", { name: /^Filter/ })) return;
  fireEvent.click(await screen.findByRole("button", { name: /^Filter/ }));
  await screen.findByRole("dialog", { name: /^Filter/ });
}

/** Chooses `option` in the `filter` of the panel. */
export async function pick(filter: string, option: string) {
  await openFilters();
  fireEvent.keyDown(await screen.findByRole("combobox", { name: filter }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: option }));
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

export const removeFilter = (label: string) =>
  fireEvent.click(
    screen.getByRole("button", { name: `Remove filter: ${label}` }),
  );
