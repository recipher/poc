import { fireEvent, screen, within } from "@testing-library/react";

export async function chooseOption(
  scope: Pick<typeof screen, "getByRole">,
  label: string,
  option: string | RegExp,
) {
  const control = scope.getByRole("combobox", { name: label });
  fireEvent.click(control);
  fireEvent.keyDown(control, { key: "Enter" });
  fireEvent.click(
    within(await screen.findByRole("listbox")).getByRole("option", {
      name: option,
    }),
  );
}
