import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { useInlineChecks } from "../hooks/use-inline-checks";
import { FormField } from "./form-field";
import { Input } from "./input";
import { RadioGroup, RadioGroupItem } from "./radio-group";

function radio(name: string) {
  return screen.getByRole("radio", { name });
}

/** A form that refuses an empty name or kind, with no kind chosen at first. */
function MilestoneForm({ onSave }: { onSave: (values: object) => void }) {
  const { form, field } = useInlineChecks({
    fields: ["name", "kind"],
    idPrefix: "set",
    check: (values) => ({
      ...(!values.name && { name: "Enter a name" }),
      ...(!values.kind && { kind: "Choose a kind" }),
    }),
  });
  return (
    <form
      {...form}
      onSubmit={(event) => {
        form.onSubmit(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        onSave(Object.fromEntries(new FormData(event.currentTarget)));
      }}
    >
      <FormField {...field("name")} label="Name">
        {(control) => <Input {...control} name="name" defaultValue="Spring" />}
      </FormField>
      <FormField {...field("kind")} group label="Kind" hint="Set once">
        {(control) => (
          <RadioGroup {...control} name="kind" required>
            <RadioGroupItem value="days">Days</RadioGroupItem>
            <RadioGroupItem value="months" hint="Counted from the first">
              Months
            </RadioGroupItem>
          </RadioGroup>
        )}
      </FormField>
      <button>Save</button>
      <button type="reset">Reset</button>
    </form>
  );
}

it("moves the choice with the arrow keys, round the ends and past a disabled option", async () => {
  const onValueChange = vi.fn();
  const user = userEvent.setup();
  render(
    <RadioGroup
      aria-label="Repeat"
      defaultValue="weekly"
      onValueChange={onValueChange}
    >
      <RadioGroupItem value="daily">Daily</RadioGroupItem>
      <RadioGroupItem value="weekly">Weekly</RadioGroupItem>
      <RadioGroupItem value="monthly" disabled>
        Monthly
      </RadioGroupItem>
      <RadioGroupItem value="yearly">Yearly</RadioGroupItem>
    </RadioGroup>,
  );

  await user.tab();
  expect(radio("Weekly")).toHaveFocus();
  // Held down and let go, as focus moves, and so chooses, in between.
  await user.keyboard("{ArrowDown>}");
  await vi.waitFor(() => expect(radio("Yearly")).toHaveFocus());
  await user.keyboard("{/ArrowDown}");
  expect(radio("Yearly")).toBeChecked();
  await user.keyboard("{ArrowRight>}");
  await vi.waitFor(() => expect(radio("Daily")).toHaveFocus());
  await user.keyboard("{/ArrowRight}");
  expect(radio("Daily")).toBeChecked();
  expect(radio("Weekly")).not.toBeChecked();
  expect(onValueChange.mock.calls).toEqual([["yearly"], ["daily"]]);
});

it("names the group and each option, and describes an option with its hint", () => {
  render(<MilestoneForm onSave={vi.fn()} />);

  const group = screen.getByRole("radiogroup", { name: "Kind" });
  expect(group).toBeRequired();
  expect(group).toHaveAccessibleDescription("Set once");
  expect(radio("Days")).not.toHaveAccessibleDescription();
  expect(radio("Months")).toHaveAccessibleDescription("Counted from the first");
});

it("chooses an option by its label or its hint", async () => {
  const user = userEvent.setup();
  render(<MilestoneForm onSave={vi.fn()} />);

  await user.click(screen.getByText("Days"));
  expect(radio("Days")).toBeChecked();
  await user.click(screen.getByText("Counted from the first"));
  expect(radio("Months")).toBeChecked();
});

it("ties the field’s error to the group, goes to it on saving, and submits the choice", async () => {
  const onSave = vi.fn();
  const user = userEvent.setup();
  render(<MilestoneForm onSave={onSave} />);
  const group = screen.getByRole("radiogroup", { name: "Kind" });

  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(group).toBeInvalid();
  expect(group).toHaveAccessibleDescription("Choose a kind");
  expect(radio("Days")).toHaveFocus();
  expect(onSave).not.toHaveBeenCalled();

  await user.click(radio("Months"));
  await vi.waitFor(() => expect(group).toBeValid());
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(onSave).toHaveBeenCalledWith({ name: "Spring", kind: "months" });

  await user.click(screen.getByRole("button", { name: "Reset" }));
  expect(radio("Months")).not.toBeChecked();
});
