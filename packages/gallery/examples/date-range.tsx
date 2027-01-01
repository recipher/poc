import { DateRange } from "@poc/ui/components/date-range";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { type ComponentProps, useState } from "react";

import { Opened } from "../src/opened.tsx";

function Range({
  first = "",
  last = "",
  ...props
}: { first?: string; last?: string } & Omit<
  ComponentProps<typeof DateRange>,
  "first" | "last" | "value" | "onValueChange"
> & { error?: string }) {
  const [value, setValue] = useState({ first, last });
  const { error, ...rest } = props;
  return (
    <DateRange
      first={{ name: "firstDay", label: "First day" }}
      last={{ name: "lastDay", label: "Last day", ...(error && { error }) }}
      value={value}
      onValueChange={setValue}
      required
      {...rest}
    />
  );
}

const weeks = (
  <FormField name="weeks" id="weeks" label="Weeks">
    {(control) => <Input {...control} type="number" defaultValue={2} />}
  </FormField>
);

/** Chosen, with what’s wrong, and with a field between the two. */
export function InAForm() {
  return (
    <div className="flex w-[29rem] flex-col gap-4">
      <Range first="2027-03-18" last="2027-03-24" />
      <Range first="2027-03-18" error="Give a last day" />
      <Range first="2027-03-18" last="2027-03-31" between={weeks} />
    </div>
  );
}

export function StackedOnAPhone() {
  return (
    <div className="flex flex-col gap-4">
      <Range first="2027-03-18" last="2027-03-24" />
      <Range first="2027-03-18" last="2027-03-31" between={weeks} />
    </div>
  );
}

function PayDates({ first = "", last = "" }) {
  const [value, setValue] = useState({ first, last });
  return (
    <DateRange
      size="sm"
      first={{ name: "from", label: "Pay date from", placeholder: "From" }}
      last={{ name: "to", label: "Pay date to", placeholder: "To" }}
      value={value}
      onValueChange={setValue}
    />
  );
}

/** As wide as the panel it’s in, with neither date chosen, one, and both. */
export function InFilters() {
  return (
    <div className="flex w-72 flex-col gap-4">
      <PayDates />
      <PayDates first="2027-03-01" />
      <PayDates first="2027-03-01" last="2027-03-31" />
    </div>
  );
}

export function InFiltersOnAPhone() {
  return <PayDates first="2027-03-01" />;
}

/** The last date, where none before the first can be chosen. */
export function LastDateOpen() {
  return (
    <div className="w-[29rem]">
      <Opened button="[name=lastDay] + button">
        <Range first="2027-03-18" last="2027-03-24" />
      </Opened>
    </div>
  );
}
