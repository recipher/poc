/** PROTOTYPE C: years of service as a ledger, beside what a Worker would get. */
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  amountText,
  check,
  countsFromText,
  dateText,
  giving,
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
  WaitingFields,
  type LeaveProps,
  type LeaveYearProps,
} from "./shared";

/** A bar for each year of service, the layer above's as a line over it. */
export function CellC({
  leave,
  above,
}: {
  leave: Leave;
  above: { value: Leave; from: Layer } | undefined;
}) {
  const end = Math.max(
    leave.steps.at(-1)?.months ?? 0,
    above?.value.steps.at(-1)?.months ?? 0,
  );
  const every = Math.max(12, Math.ceil(end / 12 / 12) * 12);
  const at = Array.from(
    { length: Math.floor(end / every) + 2 },
    (_, n) => n * every,
  );
  const same = above?.value.unit === leave.unit ? above : undefined;
  const top = Math.max(
    ...at.map((n) =>
      Math.max(giving(leave, n), same ? giving(same.value, n) : 0),
    ),
  );
  const last = leave.steps.at(-1);
  return (
    <>
      <span className="block">
        {amountText(leave.allowance, leave.unit)}
        {last && ` → ${amountText(last.amount, leave.unit)}`}
      </span>
      {end > 0 && (
        <span aria-hidden className="my-1 flex h-10 items-end gap-0.5">
          {at.map((n) => (
            <span key={n} className="relative h-full w-3">
              <span
                className="absolute bottom-0 w-full rounded-t-sm bg-primary/50"
                style={{ height: `${(giving(leave, n) / top) * 100}%` }}
              />
              {same && (
                <span
                  className="absolute w-full border-t-2 border-amber-500"
                  style={{ bottom: `${(giving(same.value, n) / top) * 100}%` }}
                />
              )}
            </span>
          ))}
        </span>
      )}
      {last && (
        <span className="block text-xs font-normal">
          over {lengthText(last.months)} · {countsFromText(leave).toLowerCase()}
        </span>
      )}
      <span className="block text-xs font-normal">
        Needs approval · Not backdated
        {leave.waiting && ` · ${waitingText(leave.waiting)}`}
      </span>
    </>
  );
}

function Preview({
  leaveYear,
  leave,
  from,
  count,
}: {
  leaveYear: LeaveYear;
  leave: Leave;
  from: string;
  count: number;
}) {
  const [start, setStart] = useState(from);
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/50 p-3 text-sm">
      <label className="flex items-center gap-2">
        Someone who starts on
        <Input
          type="date"
          className="w-40 bg-background"
          value={start}
          onChange={(event) => setStart(event.target.value)}
        />
      </label>
      <table className="text-xs">
        <tbody>
          {yearsOf(leaveYear, leave, start, count).map((year) => (
            <tr key={year.first.getTime()}>
              <td className="py-1 pr-2 whitespace-nowrap">
                {dateText(year.first)} – {dateText(year.last)}
              </td>
              <td className="pr-2 font-medium whitespace-nowrap">
                {amountText(year.has, leave.unit)}
              </td>
              <td className="text-muted-foreground">
                {year.has < year.allowance
                  ? year.has === 0
                    ? "in the Waiting period"
                    : `of ${amountText(year.allowance, leave.unit)}, a part year`
                  : year.reached &&
                    `${lengthText(year.reached.months)} on ${dateText(year.reached.on)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The choice on the left, a Worker's first years on the right. */
export function LeaveYearC({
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
  return (
    <Box
      wide
      title={`Leave year in ${policy.name}`}
      description={
        above &&
        `${above.from.name} starts it on: ${leaveYearText(above.value)}.`
      }
      onClose={onClose}
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-3 text-sm">
          <Label>Starts</Label>
          <Choose
            label="Starts"
            className="w-full"
            value={year.kind === "fixed" ? "fixed" : String(year.months)}
            onChange={(to) =>
              setYear(
                to === "fixed"
                  ? { kind: "fixed", day: 1, month: 1 }
                  : { kind: "start", months: Number(to) },
              )
            }
            options={[
              ["fixed", "On the same day for everyone"],
              ...offsets.map(
                ([key]) =>
                  [
                    key,
                    leaveYearText({ kind: "start", months: Number(key) }),
                  ] as const,
              ),
            ]}
          />
          {year.kind === "fixed" && (
            <div className="flex gap-2">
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
            </div>
          )}
          {!sameYear(year, initial) && (
            <Note>{movingText(policy.workers)}</Note>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Label>Their Annual leave would be</Label>
          <Preview leaveYear={year} leave={leave} from={start} count={4} />
          {note && <Note>{note}</Note>}
        </div>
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

/** A row for every year of service: type an amount where it rises. */
export function LeaveC({
  policy,
  initial,
  above,
  leaveYear,
  start,
  onSave,
  onClose,
}: LeaveProps) {
  const [leave, setLeave] = useState(initial);
  const [plus, setPlus] = useState((initial.steps[0]?.months ?? 0) % 12);
  const [rows, setRows] = useState(
    Math.max(8, Math.floor((initial.steps.at(-1)?.months ?? 0) / 12) + 2),
  );
  const { errors, steps } = check(leave);
  const failed = Object.values(errors)[0];
  const at = Array.from({ length: rows }, (_, n) => n * 12 + plus).filter(
    (n) => n > 0,
  );
  const type = (n: number, amount: number) =>
    setLeave({
      ...leave,
      steps: [
        ...leave.steps.filter((step) => step.months !== n),
        ...(Number.isNaN(amount) ? [] : [{ months: n, amount }]),
      ].sort((a, b) => a.months - b.months),
    });
  return (
    <Box
      wide
      title={`Annual leave in ${policy.name}`}
      description="Setting it here replaces all of its settings."
      onClose={onClose}
    >
      <div className="grid max-h-[65vh] gap-5 overflow-y-auto px-1 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Before />
          <WaitingFields
            waiting={leave.waiting}
            onChange={(waiting) => setLeave({ ...leave, waiting })}
          />
          <After />
          <Label>What someone would get</Label>
          <Preview
            leaveYear={leaveYear}
            leave={{ ...leave, steps }}
            from={start}
            count={9}
          />
        </div>
        <div className="flex flex-col gap-3 text-sm">
          <Label>Allowance by length of service</Label>
          <div className="flex items-center gap-2">
            Rows at each year
            <Choose
              label="Plus months"
              className="w-40"
              value={String(plus)}
              options={Array.from(
                { length: 12 },
                (_, n) =>
                  [String(n), n === 0 ? "exactly" : `and ${n} months`] as const,
              )}
              onChange={(to) => {
                setPlus(Number(to));
                setLeave({
                  ...leave,
                  steps: leave.steps.map((step) => ({
                    ...step,
                    months: Math.floor(step.months / 12) * 12 + Number(to),
                  })),
                });
              }}
            />
          </div>
          <table className="text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="font-normal">From</th>
                <th className="font-normal">Here</th>
                {above && <th className="font-normal">{above.from.name}</th>}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-0.5">The start</td>
                <td>
                  <Amount
                    label="Allowance"
                    unit={leave.unit}
                    value={leave.allowance}
                    onChange={(allowance) => setLeave({ ...leave, allowance })}
                  />
                </td>
                {above && (
                  <td className="text-muted-foreground">
                    {amountText(above.value.allowance, above.value.unit)}
                  </td>
                )}
              </tr>
              {at.map((n) => {
                const step = leave.steps.find(({ months: m }) => m === n);
                return (
                  <tr key={n}>
                    <td className="py-0.5 pr-2 whitespace-nowrap">
                      {lengthText(n)}
                    </td>
                    <td>
                      <Num
                        label={`From ${lengthText(n)}`}
                        className={cn("w-24", step && "font-medium")}
                        step={0.5}
                        value={step?.amount ?? Number.NaN}
                        placeholder={String(giving(leave, n))}
                        onChange={(amount) => type(n, amount)}
                      />
                    </td>
                    {above && (
                      <td
                        className={cn(
                          "text-muted-foreground",
                          above.value.unit === leave.unit &&
                            giving(leave, n) < giving(above.value, n) &&
                            "font-medium text-amber-700",
                        )}
                      >
                        {amountText(giving(above.value, n), above.value.unit)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button
            type="button"
            className="self-start text-xs underline"
            onClick={() => setRows(rows + 10)}
          >
            Show 10 more years
          </button>
          <Hint>
            Type only where it rises: a blank row keeps the amount above it.
          </Hint>
          {failed && (
            <p className="text-xs font-medium text-destructive">{failed}</p>
          )}
          <CountsFrom
            leave={leave}
            above={above}
            onChange={(countsFrom) => setLeave({ ...leave, countsFrom })}
          />
          <LessNote leave={{ ...leave, steps }} above={above} />
        </div>
      </div>
      <Foot
        onClose={onClose}
        onSave={() => failed === undefined && onSave({ ...leave, steps })}
        back={
          policy.leave && above
            ? { label: `Use ${above.from.name}`, go: () => onSave(undefined) }
            : undefined
        }
      />
    </Box>
  );
}
