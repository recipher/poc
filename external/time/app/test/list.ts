import { fireEvent, screen, within } from "@testing-library/react";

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
