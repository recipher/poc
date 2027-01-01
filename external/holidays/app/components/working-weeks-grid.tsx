import { CheckCircleIcon, TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { countryName, type Country } from "@poc/ui/lib/countries";
import {
  type IsoWeekday,
  isoWeekdayNames,
  isoWeekdays,
  isoWeekdayShortNames,
  type WorkingWeek,
} from "@poc/ui/lib/working-weeks";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { useSubmission } from "@poc/ui/react-router";
import { Form, useFetcher } from "react-router";

import { type WorkingWeekIntent } from "../lib/working-weeks";

export function WorkingWeeksGrid({
  workingWeeks,
}: {
  workingWeeks: WorkingWeek[];
}) {
  return (
    <Table aria-label="Working weeks" className="w-fit">
      <TableHeader>
        <TableRow>
          <TableHead className="pr-6 pl-0">Country</TableHead>
          {isoWeekdays.map((day) => (
            <TableHead key={day} className="w-12 text-center">
              {isoWeekdayShortNames[day]}
            </TableHead>
          ))}
          <TableHead className="max-md:sticky max-md:right-0 max-md:bg-background">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {workingWeeks.map(({ country, days }) => (
          <TableRow key={country}>
            <TableHead scope="row" className="pr-6 pl-0 font-normal">
              <CountryWithFlag country={country} />
            </TableHead>
            {isoWeekdays.map((day) => (
              <TableCell key={day} className="px-1">
                <DayToggle
                  country={country}
                  day={day}
                  working={days.includes(day)}
                />
              </TableCell>
            ))}
            {/* In reach on a phone, where the days scroll beneath it. */}
            <TableCell className="max-md:sticky max-md:right-0 max-md:bg-background">
              <RemoveWorkingWeek country={country} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Asks first, as Entities and Time work with the Country's Working week. */
function RemoveWorkingWeek({ country }: { country: Country }) {
  const name = countryName(country);
  const intent = "remove" satisfies WorkingWeekIntent;
  const removing = useSubmission({ intent, country });
  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={`Remove ${name}`}
        >
          <TrashIcon aria-hidden className="size-4" />
        </Button>
      }
      verb="Remove"
      record={name}
      text={
        <p>
          It goes back to Monday to Friday, for every day, past and future. You
          can add it again, then set its days.
        </p>
      }
      {...removing}
      renderForm={({ children, ...props }) => (
        <Form method="post" {...props}>
          <input type="hidden" name="intent" value={intent} />
          <input type="hidden" name="country" value={country} />
          {children}
        </Form>
      )}
    />
  );
}

/**
 * A day of a Country's Working week, as a toggle, pressed and ticked for a
 * Working day, labelled like "Saudi Arabia, Tuesday". A click saves at
 * once, setting the day to what the Administrator saw it become, never
 * flipping it, so a stale page undoes nothing. It shows that state while
 * it saves, then whatever was saved.
 */
function DayToggle({
  country,
  day,
  working,
}: {
  country: Country;
  day: IsoWeekday;
  working: boolean;
}) {
  const fetcher = useFetcher();
  const pressed = fetcher.formData
    ? fetcher.formData.get("working") === "true"
    : working;
  const name = countryName(country);
  return (
    <fetcher.Form method="post">
      <input
        type="hidden"
        name="intent"
        value={"set-day" satisfies WorkingWeekIntent}
      />
      <input type="hidden" name="country" value={country} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="working" value={String(!pressed)} />
      <button
        type="submit"
        aria-pressed={pressed}
        aria-label={`${name}, ${isoWeekdayNames[day]}`}
        className="mx-auto flex size-8 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {pressed && <CheckCircleIcon aria-hidden className="size-4" />}
      </button>
    </fetcher.Form>
  );
}
