import { Button } from "@poc/ui/components/button";
import { useState } from "react";

import { useDialogForm } from "../lib/dialog-form";
import {
  leaveYearAfter,
  type LeaveYearBounds,
  leaveYearHolding,
} from "../lib/leave-year";
import { leaveYearDatesText } from "../lib/leave-year-names";
import { type ListedYearlyAddition, noEnd } from "../lib/yearly-additions";
import {
  earnedForNext,
  figuresClass,
  useYearlyFields,
  useYearlyPreview,
  yearsFrom,
} from "../lib/yearly-addition-form";
import {
  WarningNote,
  Buttons,
  FormDialog,
  FormError,
  HiddenFields,
} from "./policy-dialogs/dialog-parts";
import { YearlyFields, YearSoFar } from "./yearly-addition-fields";

/** The Entitlement before and after a change, once the server has said. */
function ChangeSoFar({
  addition: { typeName, leaveYears },
  today,
  preview,
}: {
  addition: ListedYearlyAddition;
  today: string;
  preview: ReturnType<typeof useYearlyPreview>;
}) {
  const { bounds: current } = leaveYearHolding(leaveYears, today);
  const { bounds: next } = leaveYearAfter(leaveYears, current);
  return (
    <div className={figuresClass}>
      <p className="text-xs text-muted-foreground">
        {typeName} {preview?.was?.forNextYear ? earnedForNext : "Entitlement"}{" "}
        with the change. Leave years that have ended stay as they were.
      </p>
      <div aria-live="polite">
        {preview?.was ? (
          <ul aria-label="Entitlement" className="divide-y">
            <YearSoFar
              label={`This Leave year, ${leaveYearDatesText(current)}`}
              days={preview.was.current}
              unit={preview.unit}
              after={preview.now.current}
            />
            <YearSoFar
              label={`Next Leave year, ${leaveYearDatesText(next)}`}
              days={preview.was.next}
              unit={preview.unit}
              after={preview.now.next}
            />
          </ul>
        ) : (
          <p>
            {preview
              ? "Nothing now: their Policy doesn’t count this Type per Leave year."
              : "–"}
          </p>
        )}
      </div>
    </div>
  );
}

/** `years` with `kept`, one's own now, first where it has ended or isn't among them. */
const withKept = (
  years: readonly LeaveYearBounds[],
  kept: LeaveYearBounds | null,
) =>
  !kept || years.some(({ start }) => start === kept.start)
    ? years
    : [kept, ...years];

/** The dialog that changes, ends or stops `addition`, as it was when opened. */
export function YearlyAdditionChangeDialog({
  addition,
  today,
  onClose,
}: {
  addition: ListedYearlyAddition;
  today: string;
  onClose: () => void;
}) {
  const [stopping, setStopping] = useState(false);
  const { workerName, typeName, notCounting } = addition;
  const over = notCounting?.why === "stopped" || notCounting?.why === "ended";
  const title = `${workerName}’s Yearly addition to ${typeName}`;
  const onOpenChange = (open: boolean) => {
    if (!open) onClose();
  };
  if (stopping) {
    return (
      <FormDialog
        open
        onOpenChange={onOpenChange}
        title={`Stop ${title}`}
        description="For one made by mistake: it stops counting in this Leave year and every later one. To let this one count, choose it as the last Leave year instead."
      >
        <StopForm addition={addition} today={today} close={onClose} />
      </FormDialog>
    );
  }
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={`Change ${title}`}
      description="A change reaches this Leave year and every later one, and none that has ended."
    >
      <ChangeForm addition={addition} today={today} close={onClose} />
      {!over && (
        <div className="flex flex-col items-start gap-1.5 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setStopping(true)}
          >
            Stop it counting
          </Button>
          <p className="text-xs text-muted-foreground">
            For one made by mistake, so that it doesn’t count this Leave year
            either.
          </p>
        </div>
      )}
    </FormDialog>
  );
}

interface ChangingProps {
  addition: ListedYearlyAddition;
  today: string;
  close: () => void;
}

/** What says which one a form changes, and what of it the form read. */
const readOf = ({ id, version, unit }: ListedYearlyAddition) => ({
  id,
  version: String(version),
  unit,
});

function ChangeForm({ addition, today, close }: ChangingProps) {
  const { fetcher, saving, errors } = useDialogForm(close);
  const { unit, amount, first, last, reason, leaveYears } = addition;
  const stopped = addition.notCounting?.why === "stopped";
  const years = yearsFrom(
    leaveYears,
    leaveYearHolding(leaveYears, today).bounds,
  );
  const fields = useYearlyFields(unit, {
    amount,
    firstYear: first.start,
    lastYear: last ? last.start : noEnd,
    reason,
  });
  const about = readOf(addition);
  const preview = useYearlyPreview(
    "preview-yearly-addition-change",
    fields.asked && { ...about, ...fields.asked },
  );
  return (
    <fetcher.Form
      method="post"
      noValidate
      aria-label="Yearly addition"
      className="flex flex-col gap-4"
    >
      {stopped && (
        <WarningNote>
          It was stopped: saving it makes it count again.
        </WarningNote>
      )}
      <HiddenFields fields={{ intent: "change-yearly-addition", ...about }} />
      <YearlyFields
        workerName={addition.workerName}
        unit={unit}
        firstYears={withKept(years, first)}
        lastYears={withKept(years, last)}
        fields={fields}
        errors={errors}
      />
      <ChangeSoFar addition={addition} today={today} preview={preview} />
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}

function StopForm({ addition, today, close }: ChangingProps) {
  const { fetcher, saving, errors } = useDialogForm(close);
  const about = readOf(addition);
  const preview = useYearlyPreview("preview-stopping-yearly-addition", about);
  return (
    <fetcher.Form
      method="post"
      aria-label="Stop the Yearly addition"
      className="flex flex-col gap-4"
    >
      <HiddenFields fields={{ intent: "stop-yearly-addition", ...about }} />
      <ChangeSoFar addition={addition} today={today} preview={preview} />
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label="Stop it" onCancel={close} />
    </fetcher.Form>
  );
}
