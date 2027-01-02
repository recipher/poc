import { ArrowDownTrayIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { DateRange } from "@poc/ui/components/date-range";
import { useState } from "react";
import { Form } from "react-router";

import { previousMonthOf } from "../lib/timesheet-export";
import { Buttons } from "./form-parts";
import { FormDialog } from "./form-dialog";

export function TimesheetExport({
  of,
  today,
  description = "A CSV of each Stretch, and each day Not worked or Missing.",
}: {
  of: Record<string, string>;
  today: string;
  description?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        <ArrowDownTrayIcon className="size-4" aria-hidden />
        Export
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Export Timesheet"
        description={description}
      >
        {open && (
          <ExportForm of={of} today={today} close={() => setOpen(false)} />
        )}
      </FormDialog>
    </>
  );
}

function ExportForm({
  of,
  today,
  close,
}: {
  of: Record<string, string>;
  today: string;
  close: () => void;
}) {
  const [range, setRange] = useState(() => previousMonthOf(today));
  return (
    <Form
      method="get"
      action="/timesheet-export"
      reloadDocument
      className="flex flex-col gap-4"
      // The export leaves the page where it is: close once it's sent.
      onSubmit={() => setTimeout(close)}
    >
      {Object.entries(of).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <DateRange
        first={{ name: "from", label: "From" }}
        last={{ name: "to", label: "To", hint: "Today at most" }}
        value={{ first: range.from, last: range.to }}
        onValueChange={({ first, last }) => setRange({ from: first, to: last })}
        max={today}
        required
      />
      <Buttons saving={false} label="Export" onCancel={close} />
    </Form>
  );
}
