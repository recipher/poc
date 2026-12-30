import { Button } from "@poc/ui/components/button";
import { DialogFooter } from "@poc/ui/components/dialog";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";

import {
  floatingText,
  proRatedText,
  givenWholeTexts,
  cutDownText,
  forNextYearEarnedText,
  forNextYearReason,
  cutDownYearText,
  employedInPart,
  pausedOff,
  pausedText,
  signedText,
} from "../lib/entitlement-text";
import { expectedIn } from "../lib/expected-carry-over";
import { proRatedDaysOf } from "../lib/balances";
import { potAmountText, yearEndText } from "../lib/balance-text";
import {
  carryOverEntryText,
  carryOverFixesOf,
  type CarryOverFix,
  type CarryOverHistory,
} from "../lib/carry-overs-explained";
import { partLabelOf } from "../lib/carry-overs";
import { shortDayText } from "../lib/days";
import type { TypeEntitlement } from "../lib/entitlements";
import type { LeaveYearBounds } from "../lib/leave-year";
import { leaveYearDatesText } from "../lib/leave-year-names";
import { amountText, figureText, sentenceCase, shownIn } from "../lib/policies";
import {
  nextStepText,
  serviceDateText,
  serviceReasonText,
} from "../lib/steps-text";
import { countsEveryDay, heldInMinutes, partsOfOne } from "../lib/unit-facts";
import { hoursAndMinutesOf } from "../lib/units";
import { ExtensionForm } from "./extension-form";
import { yearlyTotalOf } from "../lib/yearly-additions";
import { HoursAndMinutes } from "./hours-and-minutes";
import { tickClass, useDialogForm } from "../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./policy-dialogs/dialog-parts";
import { RecordBadge } from "./record-badge";
import { YearlyAdditionForm, type YearlyGiving } from "./yearly-addition-form";

export interface AdjustedCell {
  worker: { id: string; name: string; leavingDate: string | null };
  entitlement: TypeEntitlement;
  current: LeaveYearBounds;
  next: LeaveYearBounds;
  histories?: CarryOverHistory[];
  fix?: CarryOverFix;
  /** Where it may be given a Yearly addition too. */
  yearly?: YearlyGiving;
}

export function AdjustmentDialog({
  cell,
  today,
  onClose,
}: {
  cell: AdjustedCell | undefined;
  today: string;
  onClose: () => void;
}) {
  const [giving, setGiving] = useState(false);
  const close = () => {
    setGiving(false);
    onClose();
  };
  const onOpenChange = (open: boolean) => {
    if (!open) close();
  };
  if (giving && cell?.yearly) {
    return (
      <FormDialog
        open
        onOpenChange={onOpenChange}
        title={`Give ${cell.worker.name} a Yearly addition to ${cell.entitlement.type.name}`}
        description="It joins their Allowance every Leave year, and is cut down with it for a joiner, a leaver or a part-timer."
      >
        <YearlyAdditionForm
          cell={cell}
          giving={cell.yearly}
          today={today}
          close={close}
        />
      </FormDialog>
    );
  }
  return (
    <FormDialog
      open={cell !== undefined}
      onOpenChange={onOpenChange}
      title={
        cell
          ? `Adjust ${cell.worker.name}’s ${cell.entitlement.type.name}`
          : "Adjust"
      }
      description="An Adjustment is never changed or removed: counter it with another."
    >
      {cell && <AdjustmentForm cell={cell} today={today} close={close} />}
      {cell && <Extension cell={cell} close={close} />}
      {cell?.yearly && (
        <div className="flex flex-col items-start gap-1.5 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setGiving(true)}
          >
            Give a Yearly addition
          </Button>
          <p className="text-xs text-muted-foreground">
            For what they’re due every Leave year, so that nobody has to adjust
            it each time.
          </p>
        </div>
      )}
    </FormDialog>
  );
}

/**
 * Where `cell`'s Leave year takes Adjustments, the extension of a part of
 * the Carry-over into it (ADR 0088).
 */
function Extension({ cell, close }: { cell: AdjustedCell; close: () => void }) {
  const carriedIn = cell.entitlement.current.carryOvers?.at(-1);
  if (!carriedIn || cell.entitlement.closed.current) return null;
  return (
    <ExtensionForm worker={cell.worker} carryOver={carriedIn} close={close} />
  );
}

/** One entry of how an Entitlement is made up: what, why, and its days. */
export function Entry({
  label,
  days,
  strong = false,
  children,
}: {
  label: React.ReactNode;
  days: string;
  strong?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li
      className={cn(
        "flex items-baseline justify-between gap-4 py-1.5",
        strong && "font-medium",
      )}
    >
      <span className="flex flex-col gap-1">
        <span className="flex items-center gap-2">{label}</span>
        {children && (
          <span className="text-xs text-muted-foreground">{children}</span>
        )}
      </span>
      <span className="whitespace-nowrap tabular-nums">{days}</span>
    </li>
  );
}

/**
 * How `cell`'s Entitlement this Leave year is made up: the Allowance, with
 * the Length of service behind it on `today` and the next Step where its
 * Type has Steps (ADR 0105), each Yearly addition with its reason (ADR 0124),
 * their pro-rating, what paused Accrual takes off them, its Floating Holidays
 * where they float into its Type, each Carry-over into it and its Lapse, or
 * why there's none, each Adjustment, and the total. A badge tells the
 * System's Carry-over from an Administrator's Adjustment.
 */
function MadeUp({ cell, today }: { cell: AdjustedCell; today: string }) {
  const { worker, entitlement, current, histories = [] } = cell;
  const { current: made, rule, none } = entitlement;
  const {
    yearlyAdditions = [],
    carryOvers = [],
    uses,
    partUses,
    adjustments = [],
  } = made;
  const typeName = (typeId: string) => entitlement.protectorNames?.[typeId];
  const base = proRatedDaysOf(made);
  const { unit } = entitlement;
  const signed = (amount: number) => signedText(amount, unit);
  const pausedDays = made.paused ? pausedOff(made.paused, base, unit) : 0;
  // With Yearly additions, each on a line of its own, whole, what cuts them and
  // the Allowance together has one too.
  const apart = yearlyAdditions.length > 0;
  const cut = base - made.allowance - yearlyTotalOf(yearlyAdditions);
  const cutBecause = apart ? cutDownText(made, unit) : undefined;
  const { service } = made;
  const why = [
    ...(service
      ? [
          serviceReasonText({
            service,
            allowance: made.allowance,
            unit,
            yearStart: current.start,
            today,
            forApprover: true,
          }),
          serviceDateText(service),
          nextStepText(service, unit),
        ]
      : []),
    ...givenWholeTexts(made),
    !apart && made.proRated && (made.allowance > 0 || made.proRated.byMonth)
      ? `${figureText(made.allowance, unit)} a Leave year. ${proRatedText(made.proRated, base, unit)}`
      : undefined,
  ].filter((sentence) => sentence !== undefined);
  return (
    <div className="rounded-md border px-3 py-1 text-sm">
      <div className="py-1.5 text-xs text-muted-foreground">
        This Leave year, {leaveYearDatesText(current)}
        {made.proRated?.from?.reason === "cutDown" && (
          <span className="block">{cutDownYearText(current.start, true)}</span>
        )}
      </div>
      <ul aria-label="How it’s made up" className="divide-y border-t">
        <Entry
          label="Allowance"
          days={potAmountText(apart ? made.allowance : base, unit)}
        >
          {why.length > 0
            ? why.map((sentence) => (
                <span key={sentence} className="block">
                  {sentence}
                </span>
              ))
            : undefined}
        </Entry>
        {yearlyAdditions.map(({ id, days, reason }) => (
          <Entry
            key={id}
            label={<RecordBadge kind="yearly-addition" />}
            days={signed(days)}
          >
            “{reason}”
          </Entry>
        ))}
        {cutBecause !== undefined && (
          <Entry
            label={
              made.waitingPeriod?.cutShortBy
                ? "Waiting period"
                : made.proRated?.byMonth
                  ? "First Leave year"
                  : "Pro-rated"
            }
            days={cut === 0 ? "0" : signed(cut)}
          >
            {cutBecause}
          </Entry>
        )}
        {made.paused && (
          <Entry
            label="Paused"
            days={pausedDays === 0 ? "0" : signed(-pausedDays)}
          >
            {pausedText(made.paused, unit, base)}
          </Entry>
        )}
        {made.forNextYear && (
          <Entry
            label={sentenceCase(forNextYearReason(made.forNextYear))}
            days={signed(-shownIn(unit)(made.forNextYear.days))}
          >
            {forNextYearEarnedText(made.forNextYear, unit)}
          </Entry>
        )}
        {made.floatingHolidays !== undefined && (
          <Entry label="Floating Holidays" days={signed(made.floatingHolidays)}>
            {floatingText(made.floatingHolidays, employedInPart(made))}
          </Entry>
        )}
        {carryOvers.length === 0 ? (
          <Entry
            label={
              <>
                Carried over <RecordBadge kind="carry-over" />
              </>
            }
            days="–"
          >
            {none ?? "None."}
          </Entry>
        ) : (
          carryOvers.flatMap((carryOver, index) => {
            const use = uses?.[index];
            const history = histories.find(
              ({ carryOverId }) => carryOverId === carryOver.id,
            );
            return [
              <Entry
                key={carryOver.id}
                label={
                  <>
                    {partLabelOf(carryOver)} <RecordBadge kind="carry-over" />
                  </>
                }
                days={carryOver.days === 0 ? "0" : signed(carryOver.days)}
              >
                {carryOverEntryText(
                  carryOver,
                  worker.leavingDate,
                  use,
                  rule,
                  history,
                  typeName,
                  partUses?.[index],
                ).map((sentence) => (
                  <span key={sentence} className="block">
                    {sentence}
                  </span>
                ))}
              </Entry>,
              ...(use && use.lapse > 0 && use.expiryDate !== null
                ? [
                    <Entry
                      key={`${carryOver.id}-lapse`}
                      label={`Lapsed on ${shortDayText(use.expiryDate)}`}
                      days={signed(-use.lapse)}
                    />,
                  ]
                : []),
              ...(carryOver.parts ?? []).flatMap((part, partIndex) => {
                const partUse = partUses?.[index]?.[partIndex];
                if (part.days <= 0) return [];
                return [
                  <Entry
                    key={`${carryOver.id}-part-${partIndex}`}
                    label={partLabelOf(carryOver, part)}
                    days={signed(part.days)}
                  />,
                  ...(partUse &&
                  partUse.lapse > 0 &&
                  partUse.expiryDate !== null
                    ? [
                        <Entry
                          key={`${carryOver.id}-part-${partIndex}-lapse`}
                          label={`Lapsed on ${shortDayText(partUse.expiryDate)}`}
                          days={signed(-partUse.lapse)}
                        />,
                      ]
                    : []),
                ];
              }),
            ];
          })
        )}
        {adjustments.map((adjustment) => (
          <Entry
            key={adjustment.id}
            label={
              <>
                <RecordBadge kind="adjustment" />
                <span className="text-xs text-muted-foreground">
                  {adjustment.madeBy.name},{" "}
                  {shortDayText(adjustment.madeAt.slice(0, 10))}
                </span>
              </>
            }
            days={signed(adjustment.days)}
          >
            “{adjustment.reason}”
          </Entry>
        ))}
        <Entry label="Entitlement" days={amountText(made.days, unit)} strong />
      </ul>
    </div>
  );
}

/**
 * What next Leave year's Carry-over will be, as the dialog says it: nothing
 * where this one's end makes none.
 */
function nextYearText({ entitlement, current }: AdjustedCell) {
  const { forecast, endsCarryingNothing } = entitlement;
  if (endsCarryingNothing) return undefined;
  const fixed = `Next Leave year’s Carry-over is fixed when this one ends, on ${shortDayText(current.end)}.`;
  const end = forecast && yearEndText(forecast, entitlement.unit);
  const forecastText = end
    ? ` ${end.when} ${end.what}${end.detail ? `, ${end.detail}` : ""}.`
    : "";
  return `${fixed}${forecastText} An Adjustment made now is on top of it.`;
}

function AdjustmentForm({
  cell,
  today,
  close,
}: {
  cell: AdjustedCell;
  today: string;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [days, setDays] = useState(
    values?.days ?? (cell.fix ? String(cell.fix.days) : ""),
  );
  const inHours = heldInMinutes(cell.entitlement.unit);
  // In hours, the fix's minutes split into hours and minutes, signed alike.
  const fixHours = cell.fix && inHours ? Math.trunc(cell.fix.days / 60) : 0;
  const [hours, setHours] = useState(
    values?.hours ?? (cell.fix && inHours ? String(fixHours) : ""),
  );
  const [minutes, setMinutes] = useState(
    values?.minutes ??
      (cell.fix && inHours ? String(cell.fix.days - fixHours * 60) : ""),
  );
  const [reason, setReason] = useState(
    values?.reason ?? cell.fix?.reason ?? "",
  );
  const [leaveYear, setLeaveYear] = useState<"this" | "next">(
    values?.leaveYear === "next" ? "next" : "this",
  );
  const { worker, entitlement } = cell;
  const { unit } = entitlement;
  const everyDay = countsEveryDay(unit);
  const adjusted =
    leaveYear === "next" ? entitlement.next : entitlement.current;
  const now = adjusted.days;
  const closed =
    leaveYear === "next" ? entitlement.closed.next : entitlement.closed.current;
  const { carryOvers = [], uses, partUses } = entitlement.current;
  const carriedIn = carryOvers.at(-1);
  const fixes =
    leaveYear === "this" && !closed
      ? carryOvers.flatMap((carryOver, index) =>
          carryOverFixesOf(
            carryOver,
            worker.leavingDate,
            uses?.[index],
            partUses?.[index],
          ),
        )
      : [];
  const nextYear = nextYearText(cell);
  const typed = inHours
    ? (hoursAndMinutesOf(hours, minutes) ?? 0)
    : Number(days);
  const valid = inHours
    ? typed !== 0
    : days.trim() !== "" &&
      typed !== 0 &&
      Number.isInteger(typed * partsOfOne(unit));

  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label="Adjustment"
      className="flex flex-col gap-4"
    >
      <MadeUp cell={cell} today={today} />
      <input type="hidden" name="intent" value="add-adjustment" />
      <input type="hidden" name="workerId" value={worker.id} />
      <input type="hidden" name="typeId" value={entitlement.type.id} />
      <input type="hidden" name="unit" value={unit} />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Leave year</legend>
        {(["this", "next"] as const).map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="leaveYear"
              value={option}
              className={tickClass}
              checked={leaveYear === option}
              onChange={() => setLeaveYear(option)}
            />
            {option === "this"
              ? `This Leave year, ${leaveYearDatesText(cell.current)}`
              : `Next Leave year, ${leaveYearDatesText(cell.next)}`}
          </label>
        ))}
        {carriedIn && (
          <span className="text-xs text-muted-foreground">
            The Leave year to {shortDayText(carriedIn.yearLastDay)} has ended
            and takes no Adjustments.
          </span>
        )}
      </fieldset>
      {closed ? (
        <>
          <p className="text-sm text-muted-foreground">
            The Leave year{" "}
            {leaveYearDatesText(
              leaveYear === "next" ? cell.next : cell.current,
            )}{" "}
            has a Carry-over, so it takes no Adjustments.
          </p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Close
            </Button>
          </DialogFooter>
        </>
      ) : (
        <>
          {fixes.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                Put the Carry-over right
              </span>
              <div className="flex flex-wrap gap-2">
                {fixes.map((fix) => (
                  <Button
                    key={fix.label}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-auto min-h-8 shrink py-1 text-left whitespace-normal"
                    onClick={() => {
                      const whole = Math.trunc(fix.days / 60);
                      setDays(String(fix.days));
                      setHours(String(whole));
                      setMinutes(String(fix.days - whole * 60));
                      setReason(fix.reason);
                    }}
                  >
                    {fix.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {inHours ? (
            <HoursAndMinutes
              legend="Amount"
              hours={[hours, setHours]}
              minutes={[minutes, setMinutes]}
              hint="Added, or negative to take away"
              error={errors.hours}
            />
          ) : (
            <FormField
              name="days"
              id={`${id}-days`}
              label={everyDay ? "Calendar days" : "Days"}
              hint={
                everyDay
                  ? "In whole calendar days: 2 to add, or -1 to take away"
                  : "In half days: 2 to add, or -1.5 to take away"
              }
              error={errors.days}
            >
              {(control) => (
                <Input
                  {...control}
                  name="days"
                  type="number"
                  step={everyDay ? 1 : 0.5}
                  className="w-32"
                  value={days}
                  onChange={(event) => setDays(event.target.value)}
                />
              )}
            </FormField>
          )}
          <FormField
            name="reason"
            id={`${id}-reason`}
            label="Reason"
            hint={`${worker.name} reads it`}
            error={errors.reason}
          >
            {(control) => (
              <Textarea
                {...control}
                name="reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </FormField>
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <p>
              {entitlement.type.name} Entitlement: {amountText(now, unit)}
              {valid && (
                <>
                  {" "}
                  →{" "}
                  <strong className="text-foreground">
                    {amountText(now + typed, unit)}
                  </strong>
                </>
              )}
              {expectedIn(adjusted) && ", expected"}
            </p>
            {leaveYear === "next"
              ? nextYear && <p className="text-xs">{nextYear}</p>
              : carriedIn && (
                  <p className="text-xs">
                    It adds to this year’s own days and never expires. The
                    Carry-over stays as the System fixed it.
                  </p>
                )}
          </div>
          <FormError>{errors.form}</FormError>
          <Buttons saving={saving} label="Adjust" onCancel={close} />
        </>
      )}
    </fetcher.Form>
  );
}
