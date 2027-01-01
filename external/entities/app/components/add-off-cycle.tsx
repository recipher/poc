import { PlusIcon } from "@heroicons/react/16/solid";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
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
import { submissionOf } from "@poc/ui/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useFetcher } from "react-router";

import { schedulesPath, useScheduleSearch } from "../lib/schedule-search";
import type { UnmadeReason } from "../lib/schedules/schedule";
import { UnmadeReasons } from "./unmade-reasons";
import type {
  action,
  loader,
  OffCycleFields,
} from "../routes/schedules-off-cycle";

/** The Milestone set select's value for Default: a Select's item can't be "". */
const defaultKey = "default";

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
          Add Off-cycle
        </Button>
      }
    />
  );
}

export interface EditedOffCycle {
  id: string;
  name: string;
  payDate: string;
  milestoneSetId: string | null;
  milestoneSetName: string | undefined;
}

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
  const result =
    saving.data && "errors" in saving.data ? saving.data : undefined;
  const { running, error: failed } = submissionOf(saving);
  const errors: Partial<Record<OffCycleFields, string>> = result?.errors ?? {};
  const refusal =
    result?.refusal ??
    (offers.data?.closed
      ? offCycle
        ? "This Pay group is Archived, so its Off-cycles can’t be changed."
        : "This Pay group is Archived, so Off-cycles can’t be added to it."
      : undefined);
  const failure = running ? undefined : (failed ?? refusal);
  const reasons =
    offered && payDate
      ? offered.unmade[milestoneSetId]?.find(
          ({ from, to }) => payDate >= from && payDate <= to,
        )?.reasons
      : undefined;
  const choices = offered?.choices ?? [{ value: "", label: "Default" }];
  if (
    offCycle?.milestoneSetId &&
    !choices.some(({ value }) => value === offCycle.milestoneSetId)
  ) {
    choices.push({
      value: offCycle.milestoneSetId,
      label: offCycle.milestoneSetName ?? "Its Milestone set",
    });
  }

  const { load } = offers;
  useEffect(() => void load(route), [load, route]);
  // Saving redirects, which leaves no data behind: any there is says why not.
  const [sent, setSent] = useState(false);
  if (saving.state !== "idle" && !sent) setSent(true);
  const saved = sent && saving.state === "idle" && saving.data === undefined;
  const editing = offCycle !== undefined;
  useEffect(() => {
    if (saved && editing) onSaved();
  }, [saved, editing, onSaved]);

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {offCycle
            ? `Edit ${offCycle.name}`
            : `Add an Off-cycle to ${payGroupName}`}
        </DialogTitle>
        <DialogDescription>
          {offCycle
            ? "Saving generates nothing: its Draft Schedule is then Out of date until you generate it again."
            : "A one-off payment on a Pay date you choose. Adding it generates its Draft Schedule."}
        </DialogDescription>
      </DialogHeader>
      <saving.Form
        method="post"
        // Each field says itself what's wrong, as the server answers.
        noValidate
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
          hint="Moved to the Working day before, should it fall on a non-working day"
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
        {failure && (
          <Alert tone="critical">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </DialogClose>
          <Button type="submit" disabled={!offered || running || saved}>
            {offCycle ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </saving.Form>
    </>
  );
}

function Unmade({
  reasons,
  editing,
}: {
  reasons: readonly UnmadeReason[];
  editing: boolean;
}) {
  return (
    <Alert
      role="note"
      tone="warning"
      aria-label={editing ? "Before saving" : "Before adding"}
    >
      <AlertTitle>
        {editing
          ? "It can’t be generated for this Pay date:"
          : "It will be added with no Draft for this Pay date:"}
      </AlertTitle>
      <AlertDescription>
        <UnmadeReasons reasons={reasons} />
      </AlertDescription>
    </Alert>
  );
}
