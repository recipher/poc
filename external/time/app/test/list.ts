import { fireEvent, screen, waitFor, within } from "@testing-library/react";

/** Opens the panel of the list's filters, unless it's open. */
export async function openFilters() {
  const open = screen.queryByRole("dialog", { name: /^Filter/ });
  if (open) return within(open);
  fireEvent.click(await screen.findByRole("button", { name: /^Filter/ }));
  return within(await screen.findByRole("dialog", { name: /^Filter/ }));
}

/** The filter that's only on or off, named `name`, in the panel. */
export const filterSwitch = async (name: string | RegExp) =>
  (await openFilters()).findByRole("switch", { name });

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

/** The links of the rows the list of Policies shows, once it has some. */
export async function policyRows() {
  const list = await screen.findByRole("region", { name: "Policies" });
  return waitFor(() => {
    const rows = list.querySelectorAll<HTMLElement>("[data-row] a");
    if (rows.length === 0) throw new Error("No Policies are listed");
    return [...rows];
  });
}

/** The row whose text, its name first, is like `said`, once it shows. */
export const policyRow = (said: RegExp) =>
  waitFor(async () => {
    const row = (await policyRows()).find(({ textContent }) =>
      said.test(textContent),
    );
    if (!row) throw new Error(`No Policy is listed like ${said}`);
    return row;
  });
