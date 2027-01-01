import { FunnelIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Input } from "@poc/ui/components/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import {
  type Filter,
  FilterCount,
  Filters,
  showArchived,
} from "@poc/ui/patterns/filters";
import type { FilterValues } from "@poc/ui/patterns/filters";
import { useState } from "react";

import { Opened } from "../src/opened.tsx";

const account: Filter = {
  kind: "select",
  name: "account",
  label: "Account",
  all: "All Accounts",
  options: [
    { value: "acme", label: "Acme Construction" },
    { value: "brightside", label: "Brightside Homes" },
    {
      value: "long",
      label: "Donaudampfschifffahrtsgesellschaft (Northern Ireland) Ltd",
    },
  ],
};
const status: Filter = {
  kind: "select",
  name: "status",
  label: "Status",
  all: "All Statuses",
  options: [
    { value: "in-progress", label: "In progress" },
    { value: "blocked", label: "Blocked" },
  ],
};
const overdue: Filter = {
  kind: "switch",
  name: "overdue",
  label: "Overdue only",
  chip: "Overdue",
};

/** An App's page, with its state for an address, as wide as a list's column. */
function Page({
  starts = {},
  offered = [account, status, overdue],
  dates = false,
  search = true,
}: {
  starts?: FilterValues;
  offered?: readonly Filter[];
  dates?: boolean;
  search?: boolean;
}) {
  const [values, setValues] = useState(starts);
  const [query, setQuery] = useState("");
  const change = (changed: FilterValues) =>
    setValues((before) => ({ ...before, ...changed }));
  const from = typeof values.from === "string" ? values.from : "";
  const payDate: Filter = {
    kind: "other",
    names: ["from"],
    label: "Pay date",
    chip: from && "Paid from 1 Mar 2027",
    control: (
      <DatePicker
        name="from"
        aria-label="Paid from"
        value={from}
        onValueChange={(day) => change({ from: day || undefined })}
      />
    ),
  };
  return (
    <div className="w-80 max-w-full">
      <Filters
        noun={{ many: "Pay runs" }}
        search={
          search
            ? { query, onSearch: setQuery, placeholder: "Pay group" }
            : undefined
        }
        offered={[...offered, ...(dates ? [payDate] : []), showArchived]}
        values={values}
        onChange={change}
      />
    </div>
  );
}

export function NoneInUse() {
  return <Page />;
}

export function InUse() {
  return <Page starts={{ account: "acme", overdue: true, archived: true }} />;
}

/** A long choice wraps in its chip. */
export function LongChoice() {
  return <Page starts={{ account: "long", status: "blocked" }} />;
}

export function NoSearch() {
  return <Page search={false} starts={{ status: "blocked" }} />;
}

export function PanelOpen() {
  return (
    <Opened button="[data-slot=popover-trigger]">
      <Page dates starts={{ account: "acme", from: "2027-03-01" }} />
    </Opened>
  );
}

/** A list with no filter of its own. */
export function OnlyShowArchivedOpen() {
  return (
    <Opened button="[data-slot=popover-trigger]">
      <Page offered={[]} />
    </Opened>
  );
}

export function InUseOnAPhone() {
  return <Page starts={{ account: "acme", overdue: true, archived: true }} />;
}

export function PanelOpenOnAPhone() {
  return (
    <Opened button="[data-slot=sheet-trigger]">
      <Page dates starts={{ overdue: true }} />
    </Opened>
  );
}

/** A table filtered in its column heads, under the App's own search box. */
function HeadsPage() {
  const [values, setValues] = useState<FilterValues>({
    type: "Type: Received, Sent",
    who: "Who: Oliver Bennett and 2 more",
  });
  const columns = [
    { name: "type", label: "Type", chosen: 2 },
    { name: "who", label: "Who", chosen: 3 },
    { name: "status", label: "Status", chosen: 0 },
  ];
  return (
    <div className="flex flex-col gap-4">
      <Filters
        noun={{ many: "files" }}
        inHeads
        searchBox={
          <Input
            type="search"
            aria-label="Search files"
            placeholder="Title or person"
            className="max-w-sm min-w-0 flex-1"
          />
        }
        offered={columns.map(({ name, label }) => ({
          kind: "other",
          names: [name],
          label,
          chip: values[name]?.toString(),
          control: null,
        }))}
        values={values}
        onChange={(changed) => setValues({ ...values, ...changed })}
      />
      <Table aria-label="Files">
        <TableHeader>
          <TableRow>
            {columns.map(({ name, label, chosen }) => (
              <TableHead key={name}>
                <span className="md:hidden">{label}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="-ml-2.5 max-md:hidden"
                >
                  <span aria-hidden>{label}</span>
                  <span className="sr-only">
                    {`Filter by ${label}${values[name] ? `, ${chosen} chosen` : ""}`}
                  </span>
                  <FunnelIcon
                    aria-hidden
                    className="size-4 text-muted-foreground"
                  />
                  {values[name] && <FilterCount of={chosen} />}
                </Button>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Received</TableCell>
            <TableCell>Oliver Bennett</TableCell>
            <TableCell>Collected</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

export function InTableHeads() {
  return <HeadsPage />;
}

export function InTableHeadsOnAPhone() {
  return <HeadsPage />;
}
