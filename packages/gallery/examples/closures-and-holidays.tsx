import type { AppFormProps } from "@poc/ui/lib/app-form";
import {
  ClosuresAndHolidays,
  type OwnDay,
} from "@poc/ui/patterns/closures-and-holidays";

const days: OwnDay[] = [
  {
    kind: "holiday",
    name: "New Year’s Day",
    date: "2027-01-01",
    worked: false,
  },
  { kind: "workedHoliday", date: "2027-03-03" },
  { kind: "holiday", name: "Good Friday", date: "2027-03-26", worked: true },
  { kind: "closure", date: "2027-08-16", name: null },
  {
    kind: "closure",
    date: "2027-12-24",
    name: "Christmas Eve, when the yard and both offices close at the end of the day before",
  },
  {
    kind: "holiday",
    name: "Christmas Day",
    date: "2027-12-25",
    observed: "2027-12-27",
    worked: false,
  },
  {
    kind: "holiday",
    name: "Boxing Day",
    date: "2027-12-26",
    observed: "2027-12-28",
    worked: true,
  },
];

const withRegions: OwnDay[] = [
  {
    kind: "holiday",
    name: "2 January",
    date: "2027-01-02",
    observed: "2027-01-04",
    region: "GB-SCT",
    worked: false,
  },
  {
    kind: "holiday",
    name: "St Patrick’s Day",
    date: "2027-03-17",
    region: "GB-NIR",
    worked: true,
  },
  { kind: "holiday", name: "Good Friday", date: "2027-03-26", worked: false },
];

const shared = {
  country: "GB" as const,
  year: 2027,
  years: [2026, 2027, 2028],
  onYearChange: () => {},
  held: true,
  days,
};

function renderForm({ onSubmit, ...props }: AppFormProps) {
  return (
    <form
      {...props}
      onSubmit={(event) => {
        onSubmit?.(event);
        event.preventDefault();
      }}
    />
  );
}

const editing = { saving: false, added: 0, renderForm };

export function CanEdit() {
  return <ClosuresAndHolidays {...shared} editing={editing} />;
}

export function CanEditOnAPhone() {
  return <ClosuresAndHolidays {...shared} editing={editing} />;
}

export function CannotEdit() {
  return <ClosuresAndHolidays {...shared} />;
}

export function WithRegions() {
  return (
    <ClosuresAndHolidays {...shared} days={withRegions} editing={editing} />
  );
}

export function Refused() {
  return (
    <ClosuresAndHolidays
      {...shared}
      days={days.slice(0, 4)}
      editing={{
        ...editing,
        invalid: {
          errors: { date: "It’s already a Closure" },
          values: { date: "2027-08-16", name: "Summer" },
        },
      }}
    />
  );
}

export function Saving() {
  return (
    <ClosuresAndHolidays
      {...shared}
      days={days.slice(0, 4)}
      editing={{ ...editing, saving: true }}
    />
  );
}

export function NoHolidays() {
  return <ClosuresAndHolidays {...shared} days={[]} editing={editing} />;
}

export function HolidaysNotKnown() {
  return (
    <ClosuresAndHolidays
      {...shared}
      held={false}
      days={days.filter(({ kind }) => kind === "closure")}
    />
  );
}
