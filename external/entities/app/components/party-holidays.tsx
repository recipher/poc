import {
  ClosuresAndHolidays,
  type EditingDays,
} from "@poc/ui/patterns/closures-and-holidays";
import { useEditingDays, useOwnFormAction } from "@poc/ui/react-router";
import { Form, useNavigate } from "react-router";

import type { PartyHolidays } from "../data/party-holidays.server";

/**
 * A Party's Holidays tab: its Country's and its Region's, among its own Closures and
 * Worked Holidays.
 */
export function PartyHolidaysTab({
  holidays: { country, year, held, days },
  years,
  editable,
  yearTo,
  invalid,
}: {
  holidays: PartyHolidays;
  years: readonly number[];
  editable: boolean;
  yearTo: (year: number) => string;
  invalid: EditingDays["invalid"];
}) {
  const navigate = useNavigate();
  const editing = useEditingDays();
  const action = useOwnFormAction();
  return (
    <ClosuresAndHolidays
      country={country}
      year={year}
      years={years}
      onYearChange={(to) => void navigate(yearTo(to))}
      held={held}
      days={days}
      editing={
        editable
          ? {
              ...editing,
              invalid,
              renderForm: ({ children, ...props }) => (
                <Form method="post" action={action} {...props}>
                  {children}
                </Form>
              ),
            }
          : undefined
      }
    />
  );
}
