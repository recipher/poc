/**
 * PROTOTYPE (#737), throwaway. Variant A, "Week sheet": a table of days, one
 * row each, every stretch shown as its times, breaks as the gap between them.
 * Clicking a row opens it, one at a time, its stretches becoming time fields
 * until Save. Nothing is submitted, so "Timesheet" names the section. Quick by copying the day before, or last
 * week into this one. A Week or Month toggle lengthens the table.
 */
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DocumentDuplicateIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Stretch,
  type Timesheet,
  addDays,
  addMonths,
  breaks,
  dayLabel,
  daysFrom,
  daysOfMonth,
  duration,
  expectsRecord,
  isCorrection,
  kindOf,
  monthLabel,
  monthOf,
  mondayOf,
  stretchesText,
  today,
  worked,
} from "./data";
import { DayTag, StatePanel } from "./shared";

export function VariantA({ sheet }: { sheet: Timesheet }) {
  const [span, setSpan] = useState<"week" | "month">("week");
  const [monday, setMonday] = useState(mondayOf(today));
  const [month, setMonth] = useState(monthOf(today));
  // The one row open for editing, if any.
  const [editing, setEditing] = useState<string>();
  const days = span === "week" ? daysFrom(monday, 7) : daysOfMonth(month);
  const total = days.reduce(
    (sum, d) => sum + worked(sheet.records[d] ?? []),
    0,
  );
  const missing = days.filter(
    (d) => d < today && expectsRecord(d) && !sheet.records[d],
  );

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Timesheet</h1>
          <p className="text-sm text-muted-foreground">
            When you started and stopped work each day. Click a day to change
            it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border p-0.5 text-sm">
            {(["week", "month"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpan(s)}
                className={cn(
                  "rounded px-3 py-1 capitalize",
                  span === s && "bg-foreground text-background",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Earlier"
            onClick={() =>
              span === "week"
                ? setMonday(addDays(monday, -7))
                : setMonth(addMonths(month, -1))
            }
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="min-w-48 text-center font-medium">
            {span === "week"
              ? `Week of ${dayLabel(monday)}`
              : monthLabel(month)}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Later"
            onClick={() =>
              span === "week"
                ? setMonday(addDays(monday, 7))
                : setMonth(addMonths(month, 1))
            }
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
        {span === "week" && (
          <Button
            variant="outline"
            onClick={() => sheet.copyWeek(addDays(monday, -7), monday)}
          >
            <DocumentDuplicateIcon className="size-4" />
            Copy last week into empty days
          </Button>
        )}
      </div>

      {missing.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {missing.length} past Working {missing.length === 1 ? "day" : "days"}{" "}
          with nothing recorded: {missing.map(dayLabel).join(", ")}
        </p>
      )}

      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr className="border-b">
            <th className="w-40 py-2 pl-3 font-medium">Day</th>
            <th className="py-2 font-medium">Worked</th>
            <th className="w-24 py-2 pr-3 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day, i) => (
            <Row
              key={day}
              day={day}
              previous={i > 0 ? days[i - 1] : addDays(day, -1)}
              sheet={sheet}
              editing={editing === day}
              locked={editing !== undefined && editing !== day}
              onEdit={() => setEditing(day)}
              onDone={() => setEditing(undefined)}
            />
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-medium">
            <td className="py-2 pl-3">Total</td>
            <td />
            <td className="py-2 pr-3 text-right">{duration(total)}</td>
          </tr>
        </tfoot>
      </table>
      <StatePanel sheet={sheet} days={days} />
    </main>
  );
}

function Row({
  day,
  previous,
  sheet,
  editing,
  locked,
  onEdit,
  onDone,
}: {
  day: string;
  previous: string | undefined;
  sheet: Timesheet;
  /** This row is open for editing. */
  editing: boolean;
  /** Another row is open, so this one can't be. */
  locked: boolean;
  onEdit: () => void;
  onDone: () => void;
}) {
  const kind = kindOf(day);
  const stretches = sheet.records[day] ?? [];
  const future = day > today;
  const openable = !future && !editing && !locked;
  // The last earlier day with a record, to copy from.
  let source = previous;
  while (source && !sheet.records[source] && source > "2026-10-01")
    source = addDays(source, -1);

  return (
    <tr
      tabIndex={openable ? 0 : undefined}
      onClick={openable ? onEdit : undefined}
      onKeyDown={(e) => {
        if (openable && e.key === "Enter") onEdit();
      }}
      className={cn(
        "border-b align-top",
        kind.kind === "nonWorking"
          ? "bg-muted text-muted-foreground"
          : !expectsRecord(day) && "bg-muted/40",
        day === today && "bg-sky-50",
        openable && "cursor-pointer hover:bg-accent/60",
        editing && "bg-background ring-2 ring-ring/50 ring-inset",
      )}
    >
      <td className="py-2 pr-2 pl-3">
        <div className="flex flex-col gap-1">
          <span className={cn(day === today && "font-semibold")}>
            {dayLabel(day)}
          </span>
          <DayTag kind={kind} />
        </div>
      </td>
      {editing ? (
        <Editor day={day} sheet={sheet} stretches={stretches} onDone={onDone} />
      ) : (
        <>
          <td className="py-2">
            {future ? (
              <span className="text-muted-foreground">—</span>
            ) : (
              <div className="flex min-h-8 flex-wrap items-center gap-2">
                {stretches.map((stretch, i) => (
                  <span key={i} className="contents">
                    {i > 0 && (
                      <BreakChip before={stretches[i - 1]!} after={stretch} />
                    )}
                    {/* The open row's box, size for size: two time
                        fields, "to", and the Remove button's room. */}
                    <span className="inline-flex items-center gap-1 rounded-md border border-sky-600 bg-sky-600 px-1 py-0.5 text-sm text-white tabular-nums">
                      <span className="flex h-7 w-24 items-center px-2.5">
                        {stretch.start}
                      </span>
                      <span className="text-white/70">to</span>
                      <span className="flex h-7 w-24 items-center px-2.5">
                        {stretch.end}
                      </span>
                      <span className="size-4" />
                    </span>
                  </span>
                ))}
                {sheet.history[day] && (
                  <span
                    className="rounded-full border border-amber-500 px-2 py-0.5 text-xs text-amber-800"
                    title={sheet.history[day]
                      .map(
                        ({ on, was, reason }) =>
                          `${on}: was ${stretchesText(was)}${reason ? ` (${reason})` : ""}`,
                      )
                      .join("\n")}
                  >
                    Changed
                    {sheet.history[day].length > 1
                      ? ` ×${sheet.history[day].length}`
                      : ""}
                  </span>
                )}
                {!stretches.length &&
                  expectsRecord(day) &&
                  source &&
                  sheet.records[source] &&
                  !locked && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        sheet.copyInto(source, [day]);
                      }}
                    >
                      <DocumentDuplicateIcon className="size-4" />
                      Same as {dayLabel(source)}
                    </Button>
                  )}
              </div>
            )}
          </td>
          <td className="py-2 pr-3 text-right tabular-nums">
            {stretches.length ? duration(worked(stretches)) : ""}
          </td>
        </>
      )}
    </tr>
  );
}

/** The row opened: its stretches as time fields, kept until Save. */
function Editor({
  day,
  sheet,
  stretches,
  onDone,
}: {
  day: string;
  sheet: Timesheet;
  stretches: Stretch[];
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(stretches);
  const [reason, setReason] = useState("");
  const correcting = isCorrection(day, stretches);
  const save = () => {
    sheet.setDay(day, draft, reason);
    onDone();
  };
  return (
    <>
      <td
        className="py-2"
        onKeyDown={(e) => {
          if (e.key === "Escape") onDone();
          if (e.key === "Enter") save();
        }}
      >
        {correcting && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span>
              <strong>Changing a recorded day.</strong> What it says now (
              {stretchesText(stretches)}) stays in its history.
            </span>
            <Input
              value={reason}
              placeholder="Why it's changing"
              onChange={(e) => setReason(e.target.value)}
              className="h-7 max-w-64 bg-background"
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {draft.map((stretch, i) => (
            <span key={i} className="contents">
              {i > 0 && <BreakChip before={draft[i - 1]!} after={stretch} />}
              <span className="inline-flex items-center gap-1 rounded-md border px-1 py-0.5 focus-within:ring-3 focus-within:ring-ring/50">
                <Input
                  type="time"
                  autoFocus={i === 0}
                  value={stretch.start}
                  className="h-7 w-24 border-0 shadow-none focus-visible:ring-0"
                  onChange={(e) =>
                    setDraft(
                      draft.map((s, j) =>
                        j === i ? { ...s, start: e.target.value } : s,
                      ),
                    )
                  }
                />
                <span className="text-muted-foreground">to</span>
                <Input
                  type="time"
                  value={stretch.end}
                  className="h-7 w-24 border-0 shadow-none focus-visible:ring-0"
                  onChange={(e) =>
                    setDraft(
                      draft.map((s, j) =>
                        j === i ? { ...s, end: e.target.value } : s,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  aria-label="Remove"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => setDraft(draft.filter((_, j) => j !== i))}
                >
                  <XMarkIcon className="size-4" />
                </button>
              </span>
            </span>
          ))}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const last = draft.at(-1);
              setDraft([
                ...draft,
                last
                  ? { start: last.end, end: last.end }
                  : { start: "09:00", end: "17:00" },
              ]);
            }}
          >
            <PlusIcon className="size-4" />
            {draft.length ? "Stretch" : "Add"}
          </Button>
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" size="sm" onClick={onDone}>
              Cancel
            </Button>
            <Button size="sm" onClick={save}>
              Save
            </Button>
          </span>
        </div>
      </td>
      <td className="py-2 pr-3 text-right tabular-nums">
        {draft.length ? duration(worked(draft)) : ""}
      </td>
    </>
  );
}

function BreakChip({ before, after }: { before: Stretch; after: Stretch }) {
  const [gap] = breaks([before, after]);
  if (!gap) return null;
  return (
    <span
      className={cn(
        "text-xs",
        gap.minutes < 0 ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {gap.minutes < 0 ? "overlaps" : `${duration(gap.minutes)} break`}
    </span>
  );
}
