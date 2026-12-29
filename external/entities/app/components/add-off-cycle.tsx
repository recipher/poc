import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFetcher } from "react-router";

import { listInWords, unmadeReasonWords } from "../lib/schedules/generations";
import { schedulesPath, useScheduleSearch } from "../lib/schedule-search";
import type { UnmadeReason } from "../lib/schedules/schedule";
import type {
  action,
  loader,
  OffCycleFields,
} from "../routes/schedules-off-cycle";

/** The Milestone set select's value for Default: a Select's item can't be "". */
const defaultKey = "default";

/**
 * Add off-cycle, on the Schedules tab: a dialog asking for the
 * Off-cycle's name, Pay date (from today, UTC, to the end of next year)
 * and Milestone set (Default, naming the Off-cycle pool's default of the
 * Pay group's kind, then that pool's other sets), loading what it offers
 * as it opens. Should the picked Pay date be one it couldn't be generated
 * today, it says why before saving: the Country-years Entities doesn't
 * hold, then each missing Party and each Milestone's Parties with no
 * working day. Adding saves the Off-cycle and generates its Draft, then
 * shows the Generation's result.
 */
export function AddOffCycle({
  payGroupId,
  payGroupName,
}: {
  payGroupId: string;
  payGroupName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <OffCycleDialog
      payGroupId={payGroupId}
      payGroupName={payGroupName}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="sm" variant="outline">
          <PlusIcon aria-hidden className="size-4" />
          Add off-cycle
        </Button>
      }
    />
  );
}

/** An Off-cycle as its Edit dialog starts. */
export interface EditedOffCycle {
  id: string;
  name: string;
  payDate: string;
  milestoneSetId: string | null;
  /** The name of the set it names, offered should it be Archived since. */
  milestoneSetName: string | undefined;
}

/**
 * The Add off-cycle dialog, or, given `offCycle`, its Edit dialog, "Edit
 * <name>", filled in with it and saved with **Save**, which generates
 * nothing: its Draft, if any, is then Out of date. Saving closes it.
 */
export function OffCycleDialog({
  open,
  onOpenChange,
  trigger,
  ...props
}: {
  payGroupId: string;
  payGroupName: string;
  offCycle?: EditedOffCycle;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger?: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <OffCycleForm {...props} onSaved={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * The dialog's form, mounted as it opens, so it starts afresh, loading
 * what it offers then.
 */
function OffCycleForm({
  payGroupId,
  payGroupName,
  offCycle,
  onSaved,
}: {
  payGroupId: string;
  payGroupName: string;
  offCycle?: EditedOffCycle;
  onSaved: () => void;
}) {
  const offers = useFetcher<typeof loader>();
  const saving = useFetcher<typeof action>();
  const search = useScheduleSearch();
  const [payDate, setPayDate] = useState(offCycle?.payDate ?? "");
  const [milestoneSetId, setMilestoneSetId] = useState(
    offCycle?.milestoneSetId ?? "",
  );
  const route = `${schedulesPath}/${payGroupId}/off-cycle`;
  const offered = offers.data && !offers.data.closed ? offers.data : undefined;
  // Its refusal, should saving come back with one, Unsaved otherwise.
  const result =
    saving.data && "errors" in saving.data ? saving.data : undefined;
  const errors: Partial<Record<OffCycleFields, string>> = result?.errors ?? {};
  const refusal =
    result?.refusal ??
    (offers.data?.closed
      ? offCycle
        ? "This pay group is archived, so its off-cycles can’t be changed."
        : "This pay group is archived, so off-cycles can’t be added to it."
      : undefined);
  const reasons =
    offered && payDate
      ? offered.unmade[milestoneSetId]?.find(
          ({ from, to }) => payDate >= from && payDate <= to,
        )?.reasons
      : undefined;
  const choices = offered?.choices ?? [{ value: "", label: "Default" }];
  // The set it names, should it no longer be offered.
  if (
    offCycle?.milestoneSetId &&
    !choices.some(({ value }) => value === offCycle.milestoneSetId)
  ) {
    choices.push({
      value: offCycle.milestoneSetId,
      label: offCycle.milestoneSetName ?? "Its milestone set",
    });
  }

  const { load } = offers;
  useEffect(() => void load(route), [load, route]);
  // Closed once an edit's saved: its redirect leaves no data behind.
  const submitted = useRef(false);
  const editing = offCycle !== undefined;
  useEffect(() => {
    if (saving.state !== "idle") submitted.current = true;
    else if (submitted.current) {
      submitted.current = false;
      if (editing && !(saving.data && "errors" in saving.data)) onSaved();
    }
  }, [saving.state, saving.data, editing, onSaved]);

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {offCycle
            ? `Edit ${offCycle.name}`
            : `Add an off-cycle to ${payGroupName}`}
        </DialogTitle>
        <DialogDescription>
          {offCycle
            ? "Saving generates nothing: its draft schedule is then out of date until you generate it again."
            : "A one-off payment on a pay date you pick. Adding it generates its draft schedule."}
        </DialogDescription>
      </DialogHeader>
      <saving.Form
        method="post"
        action={`${route}${search}`}
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="intent" value={offCycle ? "edit" : "add"} />
        {offCycle && (
          <input type="hidden" name="offCycleId" value={offCycle.id} />
        )}
        <FormField
          name="name"
          id="off-cycle-name"
          label="Name"
          error={errors.name}
        >
          {(control) => (
            <Input
              {...control}
              name="name"
              defaultValue={offCycle?.name}
              required
            />
          )}
        </FormField>
        <FormField
          name="payDate"
          id="off-cycle-pay-date"
          label="Pay date"
          hint="Moved to the working day before, should it fall on a non-working day"
          error={errors.payDate}
        >
          {(control) => (
            <DatePicker
              {...control}
              name="payDate"
              value={payDate}
              onValueChange={setPayDate}
              min={offered?.pickable.from}
              max={offered?.pickable.to}
              required
              className="w-full"
            />
          )}
        </FormField>
        <FormField
          name="milestoneSetId"
          id="off-cycle-milestone-set"
          label="Milestone set"
          error={errors.milestoneSetId}
        >
          {(control) => (
            <>
              <input
                type="hidden"
                name="milestoneSetId"
                value={milestoneSetId}
              />
              <Select
                value={milestoneSetId || defaultKey}
                onValueChange={(next) =>
                  setMilestoneSetId(next === defaultKey ? "" : next)
                }
              >
                <SelectTrigger {...control} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {choices.map(({ value, label }) => (
                    <SelectItem key={value} value={value || defaultKey}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </FormField>
        {reasons && <Unmade reasons={reasons} editing={!!offCycle} />}
        {refusal && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {refusal}
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="submit"
            disabled={!offered || saving.state === "submitting"}
          >
            {offCycle ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </saving.Form>
    </>
  );
}

/**
 * The pre-check, for the picked Pay date: that it'll be added with no
 * draft, and why, each reason once.
 */
function Unmade({
  reasons,
  editing,
}: {
  reasons: readonly UnmadeReason[];
  /** Whether it's an edit, which generates nothing until generated again. */
  editing: boolean;
}) {
  const countryYears = [
    ...new Set(
      reasons
        .filter(({ kind }) => kind === "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ].sort();
  const parties = [
    ...new Set(
      reasons
        .filter(({ kind }) => kind !== "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ];
  return (
    <div
      role="note"
      aria-label={editing ? "Before saving" : "Before adding"}
      className="flex flex-col gap-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950"
    >
      <p className="font-medium">
        {editing
          ? "It can’t be generated for this pay date:"
          : "It will be added with no draft for this pay date:"}
      </p>
      <ul className="list-disc pl-5">
        {countryYears.length > 0 && (
          <li>
            Entities doesn’t hold the Holidays for {listInWords(countryYears)}
          </li>
        )}
        {parties.map((party) => (
          <li key={party}>{party}</li>
        ))}
      </ul>
    </div>
  );
}
