import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";
import { useFetcher } from "react-router";

import { toastFields } from "../lib/time-off-toasts";
import { durationText } from "../lib/timesheet";
import { useFocusKept } from "../lib/use-focus-kept";
import {
  previewOf,
  type PatternFormResult,
  usePatternSaved,
} from "../lib/working-pattern-saving";
import {
  maxWeeks,
  parseLength,
  patternErrors,
  patternFields,
  patternName,
  patternText,
  totalOf,
  weekdayNames,
  weeksOf,
} from "../lib/working-patterns";
import { Choice } from "./field";
import { dayHead, weekHead, weekName, weekTotal } from "./pattern-grid";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";
import {
  FormError,
  HiddenFields,
  StickyFoot,
} from "./policy-dialogs/dialog-parts";
import { WorkingPatternEffect } from "./working-pattern-effect";
import type { ShownPattern } from "./working-patterns";

/** A length as the grid shows it to edit: empty for a day not worked. */
const cellOf = (minutes: number) =>
  minutes === 0 ? "" : durationText(minutes);

/**
 * Adds a pattern, or edits `editing.pattern`'s date or days. It says what that
 * does to the Worker's Time off and Balances before anything is saved.
 */
export function WorkingPatternDialog({
  name,
  editing,
  series,
  startDate,
  today,
  onClose,
}: {
  /** The Worker's. */
  name: string;
  editing: { pattern?: ShownPattern; from: string; minutes: number[] };
  series: ShownPattern[];
  startDate: string;
  today: string;
  onClose: () => void;
}) {
  const id = useId();
  const fetcher = useFetcher<PatternFormResult>();
  const preview = useFetcher<PatternFormResult>();
  const [step, setStep] = useState<"edit" | "review">("edit");
  // Each step takes away the button that led to the other.
  const form = useFocusKept<HTMLFormElement>(step);
  const [from, setFrom] = useState(editing.from);
  const [cells, setCells] = useState(() =>
    weeksOf(editing.minutes).map((week) => week.map(cellOf)),
  );
  const { refusal, saving } = usePatternSaved(fetcher, onClose);

  const minutes = cells.flat().map(parseLength);
  // The grid's own error takes focus to the first length that's wrong.
  const shown = Math.max(0, minutes.indexOf(null));
  const checks = useInlineChecks({
    fields: patternFields,
    idPrefix: id,
    check: (values) =>
      patternErrors(values, {
        startDate,
        takenDates: series
          .filter((pattern) => pattern !== editing.pattern)
          .map((pattern) => pattern.from),
      }),
  });
  const intent = editing.pattern ? "edit" : "add";
  const seeWhatItDoes = (sent: HTMLFormElement) => {
    const fields = new FormData(sent);
    fields.set("intent", `preview-${intent}`);
    void preview.submit(fields, { method: "post" });
    setStep("review");
  };
  const previewed = previewOf(preview);
  const setCell = (w: number, d: number, value: string) =>
    setCells(
      cells.map((week, i) =>
        i === w ? week.map((cell, j) => (j === d ? value : cell)) : week,
      ),
    );
  const setWeeks = (n: number) =>
    setCells(
      n > cells.length
        ? [
            ...cells,
            ...Array.from({ length: n - cells.length }, () => [
              ...cells.at(-1)!,
            ]),
          ]
        : cells.slice(0, n),
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {editing.pattern ? "Edit Working pattern" : "Add a Working pattern"}
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              Step {step === "edit" ? 1 : 2} of 2
            </span>
          </DialogTitle>
          <DialogDescription>
            {step === "edit"
              ? "When it comes into force, and how long each day is."
              : "What it does to what’s already counted. Nothing changes until you save."}
          </DialogDescription>
        </DialogHeader>
        <fetcher.Form
          ref={form}
          method="post"
          tabIndex={-1}
          aria-label="Working pattern"
          className="flex min-w-0 flex-col gap-4 outline-none"
          {...checks.form}
          onSubmit={(event) => {
            checks.form.onSubmit(event);
            if (event.defaultPrevented || step === "review") return;
            event.preventDefault();
            seeWhatItDoes(event.currentTarget);
          }}
        >
          <HiddenFields
            fields={{
              intent,
              ...toastFields(
                editing.pattern ? "save" : "add",
                patternName(name, from),
              ),
            }}
          />
          {editing.pattern && (
            <input type="hidden" name="id" value={editing.pattern.id} />
          )}
          {/* Kept, hidden, at step 2: its fields are what's saved. */}
          <div hidden={step !== "edit"} className="flex flex-col gap-4">
            <FormField
              {...checks.field("from")}
              label="In force from"
              hint={
                from !== "" && from < today
                  ? "A date gone: Time off from then is counted again."
                  : undefined
              }
            >
              {(control) => (
                <DatePicker
                  {...control}
                  name="from"
                  value={from}
                  min={startDate}
                  required
                  onValueChange={setFrom}
                  className="w-56"
                />
              )}
            </FormField>
            <Choice
              name="weeks"
              label="Repeats every"
              inRow
              value={String(cells.length)}
              onChange={(chosen) => setWeeks(Number(chosen))}
              options={Array.from({ length: maxWeeks }, (_, i) => ({
                value: String(i + 1),
                label: i === 0 ? "week" : `${i + 1} weeks`,
              }))}
            />
            <FormField
              {...checks.field("minutes")}
              group
              label="Each day’s length"
              hint="Net of breaks: 7h30, 7:30 or 7.5. Empty is a day not worked. Week 1 is the week it comes into force."
            >
              {({
                id: firstId,
                "aria-labelledby": labelledBy,
                "aria-describedby": describedBy,
              }) => (
                <div
                  role="group"
                  aria-labelledby={labelledBy}
                  aria-describedby={describedBy}
                >
                  {minutes.map((length, i) => (
                    <input
                      key={i}
                      type="hidden"
                      name="minutes"
                      value={length ?? ""}
                    />
                  ))}
                  <Table className="w-fit tabular-nums">
                    <TableHeader>
                      <PlainRow className="border-0 text-xs">
                        {cells.length > 1 && <PlainHead />}
                        {weekdayNames.map((day) => (
                          <PlainHead key={day} scope="col" className={dayHead}>
                            {day}
                          </PlainHead>
                        ))}
                        <PlainHead scope="col" className={weekHead}>
                          Week
                        </PlainHead>
                      </PlainRow>
                    </TableHeader>
                    <TableBody>
                      {cells.map((week, w) => (
                        <PlainRow key={w} className="border-0">
                          {cells.length > 1 && (
                            <PlainHead scope="row" className={weekName}>
                              Week {w + 1}
                            </PlainHead>
                          )}
                          {week.map((cell, d) => (
                            <PlainCell key={d} className="px-0.5 py-0.5">
                              <Input
                                {...(w * 7 + d === shown && { id: firstId })}
                                aria-label={`Week ${w + 1}, ${weekdayNames[d]}`}
                                value={cell}
                                placeholder="–"
                                aria-invalid={parseLength(cell) === null}
                                onChange={(event) =>
                                  setCell(w, d, event.target.value)
                                }
                                className={cn(
                                  "h-8 w-16 px-1 text-center tabular-nums",
                                  (parseLength(cell) ?? 0) > 0 &&
                                    "bg-primary/5",
                                )}
                              />
                            </PlainCell>
                          ))}
                          <PlainCell className={weekTotal}>
                            {durationText(
                              totalOf(
                                week.map((cell) => parseLength(cell) ?? 0),
                              ),
                            )}
                          </PlainCell>
                        </PlainRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </FormField>
          </div>
          {step === "review" && (
            <div className="flex flex-col gap-4">
              <p className="rounded-md bg-muted/50 p-3 text-sm font-medium">
                From {formatDate(from)}:{" "}
                {patternText({
                  weeks: cells.length,
                  minutes: minutes.map((m) => m ?? 0),
                })}
              </p>
              <WorkingPatternEffect {...previewed} />
            </div>
          )}
          <StickyFoot>
            <FormError>{refusal}</FormError>
            <DialogFooter>
              {step === "edit" ? (
                <>
                  <Button type="button" variant="outline" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button type="submit">
                    See what it does{" "}
                    <ChevronRightIcon aria-hidden className="size-4" />
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep("edit")}
                  >
                    <ChevronLeftIcon aria-hidden className="size-4" /> Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={!previewed.preview?.ok || saving}
                  >
                    Save
                  </Button>
                </>
              )}
            </DialogFooter>
          </StickyFoot>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
