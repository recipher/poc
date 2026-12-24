/** PROTOTYPE B: Steps in a row and a dialog of their own, as Cases are. */
import { Button } from "@poc/ui/components/button";
import { useState } from "react";

import {
  amountText,
  check,
  countsFromText,
  dateText,
  lengthText,
  leaveYearText,
  movingText,
  sameYear,
  waitingNote,
  waitingText,
  yearsOf,
  type Layer,
  type Leave,
} from "./model";
import {
  After,
  Amount,
  Before,
  Box,
  Choose,
  copyNote,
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

export const CellB = ({ leave }: { leave: Leave }) => (
  <>
    <span className="block">
      {amountText(leave.allowance, leave.unit)}
      {leave.steps.length > 0 && ", then by Step"}
    </span>
    <span className="block text-xs font-normal">
      Needs approval · Not backdated
      {leave.waiting && ` · ${waitingText(leave.waiting)}`}
    </span>
  </>
);

/** Every Step on its line, what differs from the layer above marked. */
export function StepsCell({
  leave,
  above,
}: {
  leave: Leave;
  above: { value: Leave; from: Layer } | undefined;
}) {
  const dropped =
    above?.value.steps.filter(
      ({ months }) => !leave.steps.some((step) => step.months === months),
    ) ?? [];
  const lines = [
    ...leave.steps.map((step) => ({ ...step, gone: false })),
    ...dropped.map((step) => ({ ...step, gone: true })),
  ].sort((a, b) => a.months - b.months);
  if (lines.length === 0) return <span className="text-xs">None</span>;
  return (
    <span className="flex flex-col gap-0.5 text-xs">
      {lines.map(({ months: at, amount, gone }) => {
        const there = above?.value.steps.find((step) => step.months === at);
        return (
          <span key={`${at}${gone}`}>
            <span className={gone ? "font-normal line-through" : ""}>
              {lengthText(at)} ·{" "}
              {amountText(amount, gone ? above!.value.unit : leave.unit)}
            </span>
            {above && !gone && there?.amount !== amount && (
              <span className="font-normal text-amber-700 dark:text-amber-400">
                {" "}
                {there
                  ? `${above.from.name}: ${amountText(there.amount, above.value.unit)}`
                  : "added"}
              </span>
            )}
          </span>
        );
      })}
      {leave.steps.length > 0 && (
        <span className="font-normal text-muted-foreground">
          {countsFromText(leave)}
        </span>
      )}
    </span>
  );
}

/** One sentence: "Each Leave year starts on … , 6 months after it". */
export function LeaveYearB({
  policy,
  initial,
  above,
  leave,
  start,
  onSave,
  onClose,
}: LeaveYearProps) {
  const [year, setYear] = useState(initial);
  const note = waitingNote(year, leave);
  const years = yearsOf(year, leave, start, 2);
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
        <div className="flex flex-wrap items-center gap-2">
          A Leave year starts on
          <Choose
            label="Starts on"
            className="w-56"
            value={year.kind}
            onChange={(kind) =>
              setYear(
                kind === "fixed"
                  ? { kind, day: 1, month: 1 }
                  : { kind, months: 0 },
              )
            }
            options={[
              ["fixed", "a day and month"],
              ["start", "the Worker’s Start date"],
            ]}
          />
          {year.kind === "fixed" ? (
            <>
              <Num
                label="Day"
                value={year.day}
                onChange={(day) => setYear({ ...year, day })}
              />
              <Choose
                label="Month"
                value={String(year.month)}
                options={months}
                onChange={(to) => setYear({ ...year, month: Number(to) })}
              />
            </>
          ) : (
            <>
              or
              <Choose
                label="Months after"
                className="w-44"
                value={String(year.months)}
                options={offsets.map(([key, name]) =>
                  key === "0"
                    ? ([key, "no later"] as const)
                    : ([key, name] as const),
                )}
                onChange={(to) => setYear({ ...year, months: Number(to) })}
              />
            </>
          )}
        </div>
        {year.kind === "start" && years[1] && (
          <Hint>
            Started on {dateText(new Date(`${start}T00:00:00Z`))}: a Leave year
            begins each {dateText(years[1].first).replace(/ \d+$/, "")}.
          </Hint>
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

/** The Type's dialog: only a line about its Steps. */
export function LeaveB({
  policy,
  initial,
  above,
  leaveYear,
  onSave,
  onClose,
}: LeaveProps) {
  const [leave, setLeave] = useState(initial);
  const note = waitingNote(leaveYear, leave);
  return (
    <Box
      title={`Annual leave in ${policy.name}`}
      description="Setting it here replaces all of its settings."
      onClose={onClose}
    >
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-1">
        <Before />
        <div className="flex flex-col gap-1.5">
          <Label>
            {leave.steps.length
              ? "Allowance before the first Step"
              : "Allowance"}
          </Label>
          <Amount
            label="Allowance"
            unit={leave.unit}
            value={leave.allowance}
            onChange={(allowance) => setLeave({ ...leave, allowance })}
          />
          <Hint>
            {leave.steps.length
              ? `It rises by ${leave.steps.length} Steps, set in their own row.`
              : "To have it grow with length of service, use the Steps row."}
          </Hint>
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
        onSave={() => onSave(leave)}
        back={
          policy.leave && above
            ? { label: `Use ${above.from.name}`, go: () => onSave(undefined) }
            : undefined
        }
      />
    </Box>
  );
}

/** The Steps' own dialog, which can fill the list in from a rule. */
export function StepsDialog({
  policy,
  initial,
  above,
  onSave,
  onClose,
}: LeaveProps) {
  const [leave, setLeave] = useState(initial);
  const [tried, setTried] = useState(false);
  const [rule, setRule] = useState<{
    more: number;
    every: number;
    from: number;
    most: number;
  }>();
  const { errors, steps } = check(leave);
  const fill = () => {
    if (!rule || !(rule.more > 0) || !(rule.every > 0)) return;
    const made: Leave["steps"] = [];
    for (
      let amount = leave.allowance + rule.more, year = rule.from;
      amount <= rule.most && year <= 50;
      amount += rule.more, year += rule.every
    )
      made.push({ months: year * 12, amount });
    setLeave({ ...leave, steps: made });
    setRule(undefined);
  };
  const note = copyNote(policy, above);
  return (
    <Box
      title={`Annual leave’s Steps in ${policy.name}`}
      description={`A Worker has ${amountText(leave.allowance, leave.unit)} until the first Step. Each Step is the whole Allowance from that length of service on.`}
      onClose={onClose}
    >
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-1">
        <StepRows
          leave={leave}
          errors={tried ? errors : {}}
          above={above?.value.steps.length ? above : undefined}
          onChange={(to) => setLeave({ ...leave, steps: to })}
        />
        {rule ? (
          <div className="flex flex-col gap-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              <Num
                label="More"
                className="w-16"
                value={rule.more}
                onChange={(more) => setRule({ ...rule, more })}
              />
              more every
              <Num
                label="Every"
                className="w-16"
                value={rule.every}
                onChange={(every) => setRule({ ...rule, every })}
              />
              years, from
              <Num
                label="From"
                className="w-16"
                value={rule.from}
                onChange={(from) => setRule({ ...rule, from })}
              />
              years, up to
              <Num
                label="Up to"
                className="w-20"
                value={rule.most}
                onChange={(most) => setRule({ ...rule, most })}
              />
              {leave.unit}
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={fill}>
                {leave.steps.length ? "Replace the Steps" : "Fill in the Steps"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setRule(undefined)}
              >
                Cancel
              </Button>
            </div>
            <Hint>
              Only the Steps are kept, not the rule: change any of them after.
            </Hint>
          </div>
        ) : (
          <button
            type="button"
            className="self-start text-xs underline"
            onClick={() =>
              setRule({ more: 1, every: 1, from: 1, most: leave.allowance + 5 })
            }
          >
            Fill in from a rule, such as 1 more every 2 years
          </button>
        )}
        {leave.steps.length > 0 && (
          <CountsFrom
            leave={leave}
            above={above}
            onChange={(countsFrom) => setLeave({ ...leave, countsFrom })}
          />
        )}
        <LessNote leave={{ ...leave, steps }} above={above} />
        {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      </div>
      <Foot
        onClose={onClose}
        onSave={() =>
          Object.keys(errors).length
            ? setTried(true)
            : onSave({ ...leave, steps })
        }
        back={
          above && policy.leave && above.value.steps.length > 0
            ? {
                label: `Start again from ${above.from.name}’s`,
                go: () => setLeave({ ...leave, steps: above.value.steps }),
              }
            : undefined
        }
      />
    </Box>
  );
}
