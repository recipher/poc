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
import { useState } from "react";
import { useFetcher } from "react-router";

import { listInWords, unmadeReasonWords } from "../lib/schedules/generations";
import { useScheduleSearch } from "../lib/schedule-search";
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
  const offers = useFetcher<typeof loader>();
  const adding = useFetcher<typeof action>();
  const search = useScheduleSearch();
  const [open, setOpen] = useState(false);
  const [payDate, setPayDate] = useState("");
  const [milestoneSetId, setMilestoneSetId] = useState("");
  const route = `/schedules/${payGroupId}/off-cycle`;
  const offered = offers.data && !offers.data.closed ? offers.data : undefined;
  // Its refusal, should adding come back with one, Unsaved otherwise.
  const result =
    adding.data && "errors" in adding.data ? adding.data : undefined;
  const errors: Partial<Record<OffCycleFields, string>> = result?.errors ?? {};
  const refusal =
    result?.refusal ??
    (offers.data?.closed
      ? "This pay group is archived, so off-cycles can’t be added to it."
      : undefined);
  const reasons =
    offered && payDate
      ? offered.unmade[milestoneSetId]?.find(
          ({ from, to }) => payDate >= from && payDate <= to,
        )?.reasons
      : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void offers.load(route);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <PlusIcon aria-hidden className="size-4" />
          Add off-cycle
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an off-cycle to {payGroupName}</DialogTitle>
          <DialogDescription>
            A one-off payment on a pay date you pick. Adding it generates its
            draft schedule.
          </DialogDescription>
        </DialogHeader>
        <adding.Form
          method="post"
          action={`${route}${search}`}
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="intent" value="add" />
          <FormField
            name="name"
            id="off-cycle-name"
            label="Name"
            error={errors.name}
          >
            {(control) => <Input {...control} name="name" required />}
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
                    {(
                      offered?.choices ?? [{ value: "", label: "Default" }]
                    ).map(({ value, label }) => (
                      <SelectItem key={value} value={value || defaultKey}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            )}
          </FormField>
          {reasons && <Unmade reasons={reasons} />}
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
              disabled={!offered || adding.state === "submitting"}
            >
              Add
            </Button>
          </DialogFooter>
        </adding.Form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The pre-check, for the picked Pay date: that it'll be added with no
 * draft, and why, each reason once.
 */
function Unmade({ reasons }: { reasons: readonly UnmadeReason[] }) {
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
      aria-label="Before adding"
      className="flex flex-col gap-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950"
    >
      <p className="font-medium">
        It will be added with no draft for this pay date:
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
