import { ArrowDownTrayIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useId, useState } from "react";
import { Form } from "react-router";

import { previousMonthOf } from "../lib/timesheet-export";
import { Buttons, FormDialog } from "./policy-dialogs/dialog-parts";

/**
 * The **Export** button, which opens a dialog of From and To, defaulting to
 * the calendar month before `today`, To no later than it, and downloads the
 * Timesheet export's CSV (`/timesheet-export`) of whom `of` names, such as
 * `{ worker: id }`, built on the spot.
 */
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
        title="Export timesheet"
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
  const id = useId();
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
      <div className="grid grid-cols-2 gap-3">
        <FormField name="from" id={`${id}-from`} label="From">
          {(control) => (
            <Input
              {...control}
              type="date"
              name="from"
              required
              max={today}
              value={range.from}
              onChange={(event) =>
                setRange({ ...range, from: event.target.value })
              }
            />
          )}
        </FormField>
        <FormField name="to" id={`${id}-to`} label="To" hint="Today at most">
          {(control) => (
            <Input
              {...control}
              type="date"
              name="to"
              required
              min={range.from}
              max={today}
              value={range.to}
              onChange={(event) =>
                setRange({ ...range, to: event.target.value })
              }
            />
          )}
        </FormField>
      </div>
      <Buttons saving={false} label="Export" onCancel={close} />
    </Form>
  );
}
