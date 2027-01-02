import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";

import { DateRange } from "../components/date-range";
import { FormField } from "../components/form-field";
import { Input } from "../components/input";
import { pickDate } from "../testing";
import { useInlineChecks } from "./use-inline-checks";

const wrong = "Enter a length of more than none";

/** One field of two inputs, which the form sends as one, and at most an hour if short. */
function LengthForm() {
  const [short, setShort] = useState(false);
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const { form, field } = useInlineChecks({
    fields: ["length"],
    idPrefix: "shift",
    check: ({ length }) => {
      const total = Number(length);
      if (total === 0) return { length: wrong };
      return short && total > 60 ? { length: "Enter at most 1 hour" } : {};
    },
  });
  return (
    <form {...form}>
      <input
        type="hidden"
        name="length"
        value={Number(hours) * 60 + Number(minutes)}
      />
      <FormField {...field("length")} group label="Length">
        {({ "aria-labelledby": label, ...control }) => (
          <div role="group" aria-labelledby={label}>
            <Input
              {...control}
              aria-label="Hours"
              value={hours}
              onChange={(event) => setHours(event.target.value)}
            />
            <Input
              aria-label="Minutes"
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
            />
          </div>
        )}
      </FormField>
      <input
        type="checkbox"
        aria-label="Short"
        checked={short}
        onChange={(event) => setShort(event.target.checked)}
      />
      <button>Save</button>
    </form>
  );
}

const input = (name: string) => screen.getByRole("textbox", { name });

it("waits for the User to leave a field of several inputs, not one of them", async () => {
  const user = userEvent.setup();
  render(<LengthForm />);

  await user.click(input("Hours"));
  await user.tab();
  expect(input("Minutes")).toHaveFocus();
  expect(screen.queryByText(wrong)).not.toBeInTheDocument();
  await user.tab();
  expect(screen.getByText(wrong)).toBeInTheDocument();
});

it("checks a hidden input drawn from what’s typed once it’s drawn", async () => {
  const user = userEvent.setup();
  render(<LengthForm />);

  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(input("Hours")).toHaveFocus();
  expect(input("Hours")).toBeInvalid();
  await user.paste("2");
  await vi.waitFor(() => expect(input("Hours")).toBeValid());
});

it("checks by what the rest of the form has now", async () => {
  const user = userEvent.setup();
  render(<LengthForm />);

  await user.click(screen.getByRole("button", { name: "Save" }));
  await user.paste("2");
  await vi.waitFor(() => expect(input("Hours")).toBeValid());
  await user.click(screen.getByRole("checkbox", { name: "Short" }));
  expect(await screen.findByText("Enter at most 1 hour")).toBeInTheDocument();
});

function TimeOffForm() {
  const [range, setRange] = useState({ first: "", last: "" });
  const { form, field } = useInlineChecks({
    fields: ["firstDay", "lastDay"],
    idPrefix: "time-off",
    check: ({ firstDay, lastDay }) => ({
      ...(!firstDay && { firstDay: "Choose the first day" }),
      ...(!lastDay && { lastDay: "Choose the last day" }),
    }),
  });
  return (
    <form {...form}>
      <DateRange
        first={{ ...field("firstDay"), label: "First day" }}
        last={{ ...field("lastDay"), label: "Last day" }}
        value={range}
        onValueChange={setRange}
        required
      />
      <button>Save</button>
    </form>
  );
}

it("takes off an error that another field’s change puts right", async () => {
  const user = userEvent.setup();
  render(<TimeOffForm />);
  const day = (name: string) => screen.getByRole("button", { name });

  await user.tab();
  await user.tab();
  await user.tab();
  expect(day("First day")).toBeInvalid();
  expect(day("Last day")).toBeInvalid();

  await pickDate(day("First day"), "2027-03-15");
  await vi.waitFor(() => expect(day("Last day")).toBeValid());
  expect(day("First day")).toBeValid();
});

it("shows no error for a field not left yet as another changes", async () => {
  const user = userEvent.setup();
  render(<LengthForm />);

  await user.click(screen.getByRole("checkbox", { name: "Short" }));
  await user.type(input("Hours"), "2");
  await new Promise((resolve) => setTimeout(resolve));
  expect(input("Hours")).toBeValid();
});
