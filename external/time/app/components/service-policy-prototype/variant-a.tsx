/** PROTOTYPE A: everything in today's dialogs. Steps sit under the Allowance. */
import { useState } from "react";

import {
  addMonths,
  amountText,
  check,
  countsFromText,
  dateText,
  firstLess,
  lengthText,
  leaveYearText,
  movingText,
  sameYear,
  waitingNote,
  waitingText,
  yearsOf,
  type Layer,
  type Leave,
  type LeaveYear,
} from "./model";
import {
  After,
  Amount,
  Before,
  Box,
  Choose,
  CountsFrom,
  Foot,
  Hint,
  Label,
  LessNote,
  months,
  Note,
  Num,
  offsets,
  StepRows,
  WaitingFields,
  type LeaveProps,
  type LeaveYearProps,
} from "./shared";

export function CellA({
  leave,
  above,
}: {
  leave: Leave;
  above: { value: Leave; from: Layer } | undefined;
}) {
  const last = leave.steps.at(-1);
  const less = above && firstLess(leave, above.value);
  return (
    <>
      <span className="block">
        {amountText(leave.allowance, leave.unit)}
        {last &&
          `, rising to ${amountText(last.amount, leave.unit)} at ${lengthText(last.months)}`}
      </span>
      <span className="block text-xs font-normal">
        Needs approval · Not backdated
        {leave.waiting && ` · ${waitingText(leave.waiting)}`}
      </span>
      {last && (
        <span className="block text-xs font-normal">
          {leave.steps.length} Step{leave.steps.length === 1 ? "" : "s"} ·{" "}
          {countsFromText(leave).toLowerCase()}
        </span>
      )}
      {less && (
        <span className="block text-xs font-normal text-amber-700 dark:text-amber-400">
          Less than {above.from.name} from{" "}
          {less.months === 0 ? "the Start date" : lengthText(less.months)}
        </span>
      )}
    </>
  );
}

/** Two radios, each with its own fields under it. */
export function LeaveYearA({
  policy,
  initial,
  above,
  leave,
  start,
  onSave,
  onClose,
}: LeaveYearProps) {
  const [year, setYear] = useState(initial);
  const [fixed, setFixed] = useState(
    initial.kind === "fixed"
      ? initial
      : ({ kind: "fixed", day: 1, month: 1 } as const satisfies LeaveYear),
  );
  const [own, setOwn] = useState(
    initial.kind === "start"
      ? initial
      : ({ kind: "start", months: 0 } as const),
  );
  const note = waitingNote(year, leave);
  const [first, second] = yearsOf(year, leave, start, 2);
  const pick = (to: LeaveYear) => {
    setYear(to);
    if (to.kind === "fixed") setFixed(to);
    else setOwn(to as typeof own);
  };
  return (
    <Box
      title={`Leave year in ${policy.name}`}
      description={
        above &&
        `${above.from.name} starts it on: ${leaveYearText(above.value)}.`
      }
      onClose={onClose}
    >
      <div className="flex flex-col gap-3 text-sm">
        <label className="flex items-center gap-2 font-medium">
          <input
            type="radio"
            className="size-4 accent-primary"
            checked={year.kind === "fixed"}
            onChange={() => pick(fixed)}
          />
          On the same day for everyone
        </label>
        {year.kind === "fixed" && (
          <div className="flex gap-2 pl-6">
            <Num
              label="Day"
              value={year.day}
              onChange={(day) => pick({ ...year, day })}
            />
            <Choose
              label="Month"
              value={String(year.month)}
              options={months}
              onChange={(to) => pick({ ...year, month: Number(to) })}
            />
          </div>
        )}
        <label className="flex items-center gap-2 font-medium">
          <input
            type="radio"
            className="size-4 accent-primary"
            checked={year.kind === "start"}
            onChange={() => pick(own)}
          />
          By each Worker’s Start date
        </label>
        {year.kind === "start" && (
          <div className="flex flex-col gap-2 pl-6">
            <Choose
              label="Months after"
              className="w-48"
              value={String(year.months)}
              options={offsets}
              onChange={(to) => pick({ kind: "start", months: Number(to) })}
            />
            {first && second && (
              <Hint>
                For someone who starts on{" "}
                {dateText(addMonths(new Date(`${start}T00:00:00Z`), 0))}:{" "}
                {dateText(first.first)} to {dateText(first.last)}
                {year.months > 0 && ", counted from their Start date"}, then
                from {dateText(second.first)}.
              </Hint>
            )}
          </div>
        )}
        {note && <Note>{note}</Note>}
        {!sameYear(year, initial) && <Note>{movingText(policy.workers)}</Note>}
      </div>
      <Foot
        onSave={() => onSave(year)}
        onClose={onClose}
        back={
          policy.leaveYear && above
            ? { label: `Use ${above.from.name}`, go: () => onSave(undefined) }
            : undefined
        }
      />
    </Box>
  );
}

export function LeaveA({
  policy,
  initial,
  above,
  leaveYear,
  onSave,
  onClose,
}: LeaveProps) {
  const [leave, setLeave] = useState(initial);
  const [tried, setTried] = useState(false);
  const { errors, steps } = check(leave);
  const note = waitingNote(leaveYear, leave);
  return (
    <Box
      title={`Annual leave in ${policy.name}`}
      description={`${above ? `${above.from.name} gives: ${amountText(above.value.allowance, above.value.unit)}${above.value.steps.length ? `, with ${above.value.steps.length} Steps` : ""}. ` : ""}Setting it here replaces all of its settings.`}
      onClose={onClose}
    >
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-1">
        <Before />
        <div className="flex flex-col gap-1.5">
          <Label>Allowance</Label>
          <Amount
            label="Allowance"
            unit={leave.unit}
            value={leave.allowance}
            onChange={(allowance) => setLeave({ ...leave, allowance })}
          />
        </div>
        <div className="flex flex-col gap-2 rounded-md border p-3">
          <Label>Grows with length of service</Label>
          {leave.steps.length > 0 && (
            <Hint>
              Each Step is the whole Allowance from then on. Until the first, a
              Worker has the Allowance above.
            </Hint>
          )}
          <StepRows
            leave={leave}
            errors={tried ? errors : {}}
            onChange={(to) => setLeave({ ...leave, steps: to })}
          />
          {leave.steps.length > 0 && (
            <CountsFrom
              leave={leave}
              above={above}
              onChange={(countsFrom) => setLeave({ ...leave, countsFrom })}
            />
          )}
          <LessNote leave={{ ...leave, steps }} above={above} />
        </div>
        <WaitingFields
          waiting={leave.waiting}
          onChange={(waiting) => setLeave({ ...leave, waiting })}
        />
        {note && <Note>{note}</Note>}
        <After />
      </div>
      <Foot
        onClose={onClose}
        onSave={() =>
          Object.keys(errors).length
            ? setTried(true)
            : onSave({ ...leave, steps })
        }
        back={
          policy.leave && above
            ? { label: `Use ${above.from.name}`, go: () => onSave(undefined) }
            : undefined
        }
      />
    </Box>
  );
}
