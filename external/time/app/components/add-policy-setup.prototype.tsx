/* eslint-disable react-refresh/only-export-components, @typescript-eslint/no-unused-vars -- PROTOTYPE, throwaway */
/**
 * PROTOTYPE, throwaway: wipe me once a variant wins.
 *
 * The question: "Adding a Policy takes a Country and an Account and adds
 * it empty. What should setting up all its changes in one go look like?"
 *
 * Three variants of "Set it up…" from the Add a Policy dialog, on the real
 * `/policies` page, switchable via `?variant=` (A, B, C) or the ← → keys:
 *
 * - A, Wizard: a dialog of steps, the year-wide settings, then Leave, then
 *   Absence, then a review.
 * - B, Override sheet: one wide side sheet, every setting in one table
 *   beside what the Policy would inherit, overridden in place.
 * - C, Copy from: start from another Policy's own settings, tick what to
 *   copy, tweak any of them.
 *
 * The draft is shared, so a switch keeps what's entered. Nothing is
 * written: "Add" shows what it would save. The Type editor is cut down
 * (no carry-over expiry, deficits, Protected days or Blocks for several
 * children): the real dialog's fields would fold in.
 */
import { CheckIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useState, type ReactNode } from "react";
import { useFetcher } from "react-router";

import type { ListedPolicy } from "../data/policies.server";
import type { PolicyPageData } from "../data/policy-page.server";
import {
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
  resolveType,
} from "../lib/effective-policy";
import {
  entrySummary,
  familyNames,
  holidaysText,
  leaveYearText,
  monthNames,
  noCarryOver,
  policyHref,
  timesheetText,
  type Counting,
  type Family,
  type Holidays,
  type LeaveYear,
  type PolicyEntry,
  type Timesheet,
  type Type,
  type TypeSettings,
} from "../lib/policies";
import type { GridLayer } from "./policy-grid";
import { usePrototypeVariant } from "./prototype-switcher";

export const setupVariants = [
  { key: "A", name: "Wizard" },
  { key: "B", name: "Override sheet" },
  { key: "C", name: "Copy from" },
] as const;

/** What the new Policy would set: `null`, or no entry, leaves it to its parent. */
interface Draft {
  leaveYear: LeaveYear | null;
  holidays: Holidays | null;
  timesheet: Timesheet | null;
  entries: Record<string, PolicyEntry>;
}

const emptyDraft: Draft = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
};

const placeName = (country: string) =>
  isCountry(country) ? countryName(country) : country;

const listedName = (policy: ListedPolicy) =>
  policy.country === null
    ? "Default"
    : policy.accountId === null
      ? placeName(policy.country)
      : `${policy.accountName ?? "Unknown account"} in ${placeName(policy.country)}`;

/** A Policy page's data, from either route's loader. */
type Loaded = PolicyPageData | { name: string; page?: PolicyPageData };

/** Loads the page data at `href`. */
function usePage(href: string | undefined) {
  const fetcher = useFetcher<Loaded>();
  useEffect(() => {
    if (href) void fetcher.load(href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href]);
  const loaded = fetcher.data;
  if (!loaded) return undefined;
  return "stack" in loaded ? loaded : loaded.page;
}

/** What the new Policy's stack above it comes to. */
interface Parent {
  name: string;
  stack: GridLayer[];
  types: Type[];
}

function parentHref(
  listed: ListedPolicy[],
  country: string,
  accountId: string | null,
) {
  const countryPolicy = listed.some(
    (policy) => policy.country === country && policy.accountId === null,
  );
  return accountId !== null && countryPolicy
    ? policyHref({ country, accountId: null })
    : "/policies/default";
}

const changeCount = (draft: Draft) =>
  [draft.leaveYear, draft.holidays, draft.timesheet].filter(Boolean).length +
  Object.keys(draft.entries).length;

const inheritedType = (parent: Parent, typeId: string) =>
  resolveType(parent.stack, typeId)?.settings;

const typeName = (parent: Parent) => (id: string) =>
  parent.types.find((type) => type.id === id)?.name;

const field =
  "h-8 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

// ---------------------------------------------------------------------------
// Small editors, shared by every variant.

function Segmented<V extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: V;
  options: readonly (readonly [V, string])[];
  onChange: (value: V) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-md border bg-muted/40 p-0.5"
    >
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          className={cn(
            "rounded px-2.5 py-1 text-xs",
            value === key
              ? "bg-background font-medium shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

const countingDefaults: Record<Counting["per"], Counting> = {
  none: { per: "none" },
  leaveYear: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
  arrival: {
    per: "arrival",
    unit: "weeks",
    allowance: 52,
    allowanceForSeveral: null,
    window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
    mostBlocks: null,
  },
};

const numberOr = (text: string, fallback: number) => {
  const value = Number(text);
  return text.trim() === "" || Number.isNaN(value) ? fallback : value;
};

/** A cut-down Type settings editor: the real dialog's fields would go here. */
function SettingsEditor({
  value,
  onChange,
}: {
  value: TypeSettings;
  onChange: (value: TypeSettings) => void;
}) {
  const { counting } = value;
  const set = (patch: Partial<TypeSettings>) =>
    onChange({ ...value, ...patch });
  const setCounting = (patch: Partial<Counting>) =>
    set({ counting: { ...counting, ...patch } as Counting });
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label="Counts"
        value={counting.per}
        options={[
          ["none", "Doesn’t count"],
          ["leaveYear", "Per Leave year"],
          ["arrival", "Per Arrival"],
        ]}
        onChange={(per) =>
          set(
            per === "arrival"
              ? {
                  approval: false,
                  backdating: "none",
                  counting: countingDefaults.arrival,
                }
              : { counting: countingDefaults[per] },
          )
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        {counting.per !== "arrival" && (
          <>
            <Labelled label="Backdating">
              <select
                className={cn(field, "w-40")}
                value={
                  typeof value.backdating === "number"
                    ? "days"
                    : value.backdating
                }
                onChange={(event) =>
                  set({
                    backdating:
                      event.target.value === "days"
                        ? 7
                        : (event.target.value as "none" | "unlimited"),
                  })
                }
              >
                <option value="none">None</option>
                <option value="days">Up to some days</option>
                <option value="unlimited">Without limit</option>
              </select>
            </Labelled>
            {typeof value.backdating === "number" && (
              <Labelled label="Days back">
                <Input
                  className="h-8 w-20"
                  type="number"
                  value={value.backdating}
                  onChange={(event) =>
                    set({ backdating: numberOr(event.target.value, 7) })
                  }
                />
              </Labelled>
            )}
          </>
        )}
        {counting.per === "leaveYear" && (
          <>
            <Labelled label="Allowance (days)">
              <Input
                className="h-8 w-24"
                type="number"
                step="0.5"
                value={counting.allowance}
                onChange={(event) =>
                  setCounting({
                    allowance: numberOr(event.target.value, 0),
                  })
                }
              />
            </Labelled>
            <Labelled label="Carries over (days)">
              <Input
                className="h-8 w-24"
                type="number"
                placeholder="None"
                value={counting.carryOver.cap ?? ""}
                onChange={(event) =>
                  setCounting({
                    carryOver: {
                      ...counting.carryOver,
                      cap:
                        event.target.value === ""
                          ? null
                          : numberOr(event.target.value, 0),
                    },
                  })
                }
              />
            </Labelled>
          </>
        )}
        {counting.per === "arrival" && (
          <>
            <Labelled label="Allowance">
              <div className="flex gap-1">
                <Input
                  className="h-8 w-20"
                  type="number"
                  placeholder="No limit"
                  value={counting.allowance ?? ""}
                  onChange={(event) =>
                    setCounting({
                      allowance:
                        event.target.value === ""
                          ? null
                          : numberOr(event.target.value, 0),
                    })
                  }
                />
                <select
                  className={cn(field, "w-28")}
                  value={counting.unit}
                  onChange={(event) =>
                    setCounting({
                      unit: event.target.value as "weeks" | "days",
                    })
                  }
                >
                  <option value="weeks">weeks</option>
                  <option value="days">Working days</option>
                </select>
              </div>
            </Labelled>
            <Labelled label="Window opens (weeks before)">
              <Input
                className="h-8 w-20"
                type="number"
                value={counting.window.opensWeeksBefore}
                onChange={(event) =>
                  setCounting({
                    window: {
                      ...counting.window,
                      opensWeeksBefore: numberOr(event.target.value, 0),
                    },
                  })
                }
              />
            </Labelled>
            <Labelled label="Window closes after">
              <div className="flex gap-1">
                <Input
                  className="h-8 w-16"
                  type="number"
                  value={counting.window.closes.count}
                  onChange={(event) =>
                    setCounting({
                      window: {
                        ...counting.window,
                        closes: {
                          ...counting.window.closes,
                          count: numberOr(event.target.value, 1),
                        },
                      },
                    })
                  }
                />
                <select
                  className={cn(field, "w-24")}
                  value={counting.window.closes.unit}
                  onChange={(event) =>
                    setCounting({
                      window: {
                        ...counting.window,
                        closes: {
                          ...counting.window.closes,
                          unit: event.target.value as
                            "weeks" | "months" | "years",
                        },
                      },
                    })
                  }
                >
                  <option value="weeks">weeks</option>
                  <option value="months">months</option>
                  <option value="years">years</option>
                </select>
              </div>
            </Labelled>
          </>
        )}
      </div>
      {counting.per !== "arrival" && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.approval}
            onChange={(event) => set({ approval: event.target.checked })}
          />
          Needs approval in advance
        </label>
      )}
    </div>
  );
}

function LeaveYearEditor({
  value,
  onChange,
}: {
  value: LeaveYear;
  onChange: (value: LeaveYear) => void;
}) {
  return (
    <div className="flex gap-2">
      <Input
        aria-label="Day"
        className="h-8 w-16"
        type="number"
        min={1}
        max={28}
        value={value.day}
        onChange={(event) =>
          onChange({ ...value, day: numberOr(event.target.value, 1) })
        }
      />
      <select
        aria-label="Month"
        className={cn(field, "w-36")}
        value={value.month}
        onChange={(event) =>
          onChange({ ...value, month: Number(event.target.value) })
        }
      >
        {monthNames.map((name, index) => (
          <option key={name} value={index + 1}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

function HolidaysEditor({
  value,
  onChange,
  types,
}: {
  value: Holidays;
  onChange: (value: Holidays) => void;
  types: Type[];
}) {
  const leave = types.filter((type) => type.family === "leave");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="Holidays"
        value={value.kind}
        options={[
          ["fixed", "Fixed"],
          ["floating", "Floating"],
        ]}
        onChange={(kind) =>
          onChange(
            kind === "fixed" ? { kind } : { kind, typeId: leave[0]?.id ?? "" },
          )
        }
      />
      {value.kind === "floating" && (
        <select
          aria-label="Floating into"
          className={cn(field, "w-44")}
          value={value.typeId}
          onChange={(event) =>
            onChange({ kind: "floating", typeId: event.target.value })
          }
        >
          {leave.map((type) => (
            <option key={type.id} value={type.id}>
              into {type.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function TimesheetEditor({
  value,
  onChange,
}: {
  value: Timesheet;
  onChange: (value: Timesheet) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="Timesheet"
        value={value.state}
        options={[
          ["off", "Off"],
          ["optional", "Optional"],
          ["required", "Required"],
        ]}
        onChange={(state) =>
          onChange(
            state === "required"
              ? { state, from: new Date().toISOString().slice(0, 10) }
              : { state },
          )
        }
      />
      {value.state === "required" && (
        <Input
          aria-label="Required from"
          type="date"
          className="h-8 w-40"
          value={value.from}
          onChange={(event) =>
            onChange({ state: "required", from: event.target.value })
          }
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Draft helpers.

type TypeChoice = "inherit" | "set" | "withdraw";

const choiceOf = (draft: Draft, typeId: string): TypeChoice => {
  const entry = draft.entries[typeId];
  return entry === undefined
    ? "inherit"
    : entry === "withdrawn"
      ? "withdraw"
      : "set";
};

function chooseType(
  draft: Draft,
  parent: Parent,
  type: Type,
  choice: TypeChoice,
): Draft {
  const { [type.id]: _, ...rest } = draft.entries;
  if (choice === "inherit") return { ...draft, entries: rest };
  const settings: TypeSettings = inheritedType(parent, type.id) ?? {
    approval: type.family === "leave",
    backdating: type.family === "leave" ? "none" : "unlimited",
    counting:
      type.family === "leave"
        ? countingDefaults.leaveYear
        : countingDefaults.none,
  };
  return {
    ...draft,
    entries: {
      ...rest,
      [type.id]: choice === "withdraw" ? "withdrawn" : settings,
    },
  };
}

/** Every change the draft makes, as a line, with what it replaces. */
function changeLines(draft: Draft, parent: Parent) {
  const lines: { what: string; to: string; was: string }[] = [];
  if (draft.leaveYear) {
    lines.push({
      what: "Leave year",
      to: `Starts ${leaveYearText(draft.leaveYear)}`,
      was: `Starts ${leaveYearText(resolveLeaveYear(parent.stack).leaveYear)}`,
    });
  }
  const name = typeName(parent);
  if (draft.holidays) {
    lines.push({
      what: "Holidays",
      to: holidaysText(draft.holidays, name),
      was: holidaysText(resolveHolidays(parent.stack).holidays, name),
    });
  }
  if (draft.timesheet) {
    lines.push({
      what: "Timesheet",
      to: timesheetText(draft.timesheet),
      was: timesheetText(resolveTimesheet(parent.stack).timesheet),
    });
  }
  for (const type of parent.types) {
    const entry = draft.entries[type.id];
    if (entry === undefined) continue;
    lines.push({
      what: type.name,
      to: entrySummary(entry, name),
      was: entrySummary(inheritedType(parent, type.id), name),
    });
  }
  return lines;
}

function ChangeList({ draft, parent }: { draft: Draft; parent: Parent }) {
  const lines = changeLines(draft, parent);
  if (lines.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No changes: it inherits everything from {parent.name}, as Add does
        today.
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y rounded-md border">
      {lines.map((line) => (
        <li key={line.what} className="flex flex-col gap-0.5 px-3 py-2">
          <span className="text-sm font-medium">{line.what}</span>
          <span className="text-sm">{line.to}</span>
          <span className="text-xs text-muted-foreground line-through">
            {line.was}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** PROTOTYPE: the whole draft, raw, so each change can be seen. */
function StatePanel({ draft }: { draft: Draft }) {
  return (
    <details className="rounded-md border border-dashed border-fuchsia-400 bg-fuchsia-50/50 px-3 py-2 text-xs dark:bg-fuchsia-950/20">
      <summary className="cursor-pointer font-medium text-fuchsia-700 dark:text-fuchsia-300">
        Prototype state: {changeCount(draft)} changes
      </summary>
      <pre className="mt-2 max-h-48 overflow-auto">
        {JSON.stringify(draft, null, 2)}
      </pre>
    </details>
  );
}

/** PROTOTYPE: what "Add" would have saved. Nothing is written. */
function Saved({
  draft,
  parent,
  title,
  onClose,
}: {
  draft: Draft;
  parent: Parent;
  title: string;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Prototype: nothing saved</DialogTitle>
          <DialogDescription className="text-[13px]">
            Here Add would add the {title} Policy and write these{" "}
            {changeCount(draft)} changes as one Change in its History.
          </DialogDescription>
        </DialogHeader>
        <ChangeList draft={draft} parent={parent} />
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const keepSwitcherClickable = (event: Event) => {
  if ((event.target as HTMLElement | null)?.closest("#prototype-switcher")) {
    event.preventDefault();
  }
};

interface VariantProps {
  title: string;
  parent: Parent;
  listed: ListedPolicy[];
  draft: Draft;
  setDraft: (draft: Draft) => void;
  onAdd: () => void;
  onClose: () => void;
}

const familiesOrder: Family[] = ["leave", "absence"];

// ---------------------------------------------------------------------------
// Variant A: a wizard of steps in a dialog.

const wizardSteps = [
  "Year, Holidays & Timesheet",
  "Leave",
  "Absence",
  "Review",
] as const;

function InheritOrSet<T>({
  label,
  inherited,
  inheritedText,
  value,
  onChange,
  editor,
  from,
}: {
  label: string;
  inherited: T;
  inheritedText: string;
  value: T | null;
  onChange: (value: T | null) => void;
  editor: (value: T, onChange: (value: T) => void) => ReactNode;
  from: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-sm font-medium">{label}</span>
          <span className="text-xs text-muted-foreground">
            {from}: {inheritedText}
          </span>
        </div>
        <Segmented
          label={label}
          value={value === null ? "inherit" : "set"}
          options={[
            ["inherit", "Keep"],
            ["set", "Change"],
          ]}
          onChange={(choice) => onChange(choice === "set" ? inherited : null)}
        />
      </div>
      {value !== null && editor(value, onChange)}
    </div>
  );
}

function YearWide({
  parent,
  draft,
  setDraft,
}: Pick<VariantProps, "parent" | "draft" | "setDraft">) {
  const name = typeName(parent);
  const leaveYear = resolveLeaveYear(parent.stack).leaveYear;
  const holidays = resolveHolidays(parent.stack).holidays;
  const timesheet = resolveTimesheet(parent.stack).timesheet;
  const from = `From ${parent.name}`;
  return (
    <div className="flex flex-col gap-3">
      <InheritOrSet
        label="Leave year starts"
        from={from}
        inherited={leaveYear}
        inheritedText={leaveYearText(leaveYear)}
        value={draft.leaveYear}
        onChange={(value) => setDraft({ ...draft, leaveYear: value })}
        editor={(value, onChange) => (
          <LeaveYearEditor value={value} onChange={onChange} />
        )}
      />
      <InheritOrSet
        label="Holidays"
        from={from}
        inherited={holidays}
        inheritedText={holidaysText(holidays, name)}
        value={draft.holidays}
        onChange={(value) => setDraft({ ...draft, holidays: value })}
        editor={(value, onChange) => (
          <HolidaysEditor
            value={value}
            onChange={onChange}
            types={parent.types}
          />
        )}
      />
      <InheritOrSet
        label="Timesheet"
        from={from}
        inherited={timesheet}
        inheritedText={timesheetText(timesheet)}
        value={draft.timesheet}
        onChange={(value) => setDraft({ ...draft, timesheet: value })}
        editor={(value, onChange) => (
          <TimesheetEditor value={value} onChange={onChange} />
        )}
      />
    </div>
  );
}

function TypeRows({
  family,
  parent,
  draft,
  setDraft,
}: Pick<VariantProps, "parent" | "draft" | "setDraft"> & { family: Family }) {
  const name = typeName(parent);
  return (
    <ul className="flex flex-col gap-2">
      {parent.types
        .filter((type) => type.family === family && !type.archived)
        .map((type) => {
          const choice = choiceOf(draft, type.id);
          const entry = draft.entries[type.id];
          const inherited = inheritedType(parent, type.id);
          return (
            <li
              key={type.id}
              className={cn(
                "flex flex-col gap-3 rounded-md border p-3",
                choice === "set" && "border-primary/50 bg-primary/5",
                choice === "withdraw" && "bg-muted/50",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                  <span
                    className={cn(
                      "text-sm font-medium",
                      choice === "withdraw" && "line-through",
                    )}
                  >
                    {type.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    From {parent.name}: {entrySummary(inherited, name)}
                  </span>
                </div>
                <Segmented
                  label={type.name}
                  value={choice}
                  options={[
                    ["inherit", "Keep"],
                    ["set", "Change"],
                    ["withdraw", "Withdraw"],
                  ]}
                  onChange={(next) =>
                    setDraft(chooseType(draft, parent, type, next))
                  }
                />
              </div>
              {entry !== undefined && entry !== "withdrawn" && (
                <SettingsEditor
                  value={entry}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      entries: { ...draft.entries, [type.id]: value },
                    })
                  }
                />
              )}
            </li>
          );
        })}
    </ul>
  );
}

function VariantA(props: VariantProps) {
  const { title, parent, draft, setDraft, onAdd, onClose } = props;
  const [step, setStep] = useState(0);
  const last = wizardSteps.length - 1;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        onInteractOutside={keepSwitcherClickable}
      >
        <DialogHeader>
          <DialogTitle>Set up the {title} Policy</DialogTitle>
          <DialogDescription className="text-[13px]">
            Everything starts as {parent.name}’s. Change only what differs.
          </DialogDescription>
        </DialogHeader>
        <ol className="flex items-center gap-1 text-xs">
          {wizardSteps.map((name, index) => (
            <li key={name} className="flex flex-1 items-center gap-1">
              <button
                type="button"
                onClick={() => setStep(index)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2 py-1",
                  index === step
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "flex size-4 items-center justify-center rounded-full border text-[10px]",
                    index === step && "border-primary-foreground",
                  )}
                >
                  {index < step ? <CheckIcon className="size-3" /> : index + 1}
                </span>
                {name}
              </button>
              {index < last && <span className="h-px flex-1 bg-border" />}
            </li>
          ))}
        </ol>
        <div className="min-h-72">
          {step === 0 && (
            <YearWide parent={parent} draft={draft} setDraft={setDraft} />
          )}
          {step === 1 && (
            <TypeRows
              family="leave"
              parent={parent}
              draft={draft}
              setDraft={setDraft}
            />
          )}
          {step === 2 && (
            <TypeRows
              family="absence"
              parent={parent}
              draft={draft}
              setDraft={setDraft}
            />
          )}
          {step === 3 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                Adding the {title} Policy, under {parent.name}, with:
              </p>
              <ChangeList draft={draft} parent={parent} />
            </div>
          )}
        </div>
        <StatePanel draft={draft} />
        <DialogFooter className="sm:justify-between">
          <span className="self-center text-xs text-muted-foreground">
            {changeCount(draft)} changes so far
          </span>
          <div className="flex gap-2">
            {step > 0 && (
              <Button variant="ghost" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
            {step < last ? (
              <Button onClick={() => setStep(step + 1)}>Next</Button>
            ) : (
              <Button onClick={onAdd}>Add Policy</Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Variant B: one sheet, a table of every setting beside its inherited value.

function SheetRow({
  label,
  inherited,
  overridden,
  withdrawn,
  actions,
  children,
}: {
  label: string;
  inherited: string;
  overridden: boolean;
  withdrawn?: boolean;
  actions: ReactNode;
  children?: ReactNode;
}) {
  return (
    <tr className={cn("border-t align-top", overridden && "bg-primary/5")}>
      <th
        scope="row"
        className={cn(
          "w-44 px-3 py-2.5 text-left text-sm font-medium",
          withdrawn && "line-through",
        )}
      >
        {label}
      </th>
      <td
        className={cn(
          "w-72 px-3 py-2.5 text-xs text-muted-foreground",
          overridden && "line-through",
        )}
      >
        {inherited}
      </td>
      <td className="px-3 py-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {withdrawn ? (
              <span className="text-sm">Withdrawn here</span>
            ) : overridden ? (
              children
            ) : (
              <span className="text-xs text-muted-foreground italic">
                Inherits
              </span>
            )}
          </div>
          <div className="flex shrink-0 gap-1">{actions}</div>
        </div>
      </td>
    </tr>
  );
}

function VariantB(props: VariantProps) {
  const { title, parent, draft, setDraft, onAdd, onClose } = props;
  const name = typeName(parent);
  const leaveYear = resolveLeaveYear(parent.stack).leaveYear;
  const holidays = resolveHolidays(parent.stack).holidays;
  const timesheet = resolveTimesheet(parent.stack).timesheet;
  const toggle = (overridden: boolean, set: () => void, reset: () => void) =>
    overridden ? (
      <Button size="xs" variant="ghost" onClick={reset}>
        Reset
      </Button>
    ) : (
      <Button size="xs" variant="outline" onClick={set}>
        Override
      </Button>
    );
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-[min(1100px,96vw)] gap-0 sm:max-w-none"
        onInteractOutside={keepSwitcherClickable}
      >
        <SheetHeader className="border-b">
          <SheetTitle>New Policy: {title}</SheetTitle>
          <SheetDescription className="text-[13px]">
            Under {parent.name}. Override what differs; the rest stays
            inherited, and follows {parent.name} when it changes.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 gap-6 overflow-y-auto p-4">
          <table className="w-full flex-1 border-separate border-spacing-0 text-left">
            <thead className="sticky top-0 z-10 bg-background text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Setting</th>
                <th className="px-3 py-2 font-medium">From {parent.name}</th>
                <th className="px-3 py-2 font-medium">{title}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td
                  colSpan={3}
                  className="px-3 pt-3 pb-1 text-xs font-semibold tracking-wide uppercase"
                >
                  Policy-wide
                </td>
              </tr>
              <SheetRow
                label="Leave year starts"
                inherited={leaveYearText(leaveYear)}
                overridden={draft.leaveYear !== null}
                actions={toggle(
                  draft.leaveYear !== null,
                  () => setDraft({ ...draft, leaveYear }),
                  () => setDraft({ ...draft, leaveYear: null }),
                )}
              >
                {draft.leaveYear && (
                  <LeaveYearEditor
                    value={draft.leaveYear}
                    onChange={(value) =>
                      setDraft({ ...draft, leaveYear: value })
                    }
                  />
                )}
              </SheetRow>
              <SheetRow
                label="Holidays"
                inherited={holidaysText(holidays, name)}
                overridden={draft.holidays !== null}
                actions={toggle(
                  draft.holidays !== null,
                  () => setDraft({ ...draft, holidays }),
                  () => setDraft({ ...draft, holidays: null }),
                )}
              >
                {draft.holidays && (
                  <HolidaysEditor
                    value={draft.holidays}
                    types={parent.types}
                    onChange={(value) =>
                      setDraft({ ...draft, holidays: value })
                    }
                  />
                )}
              </SheetRow>
              <SheetRow
                label="Timesheet"
                inherited={timesheetText(timesheet)}
                overridden={draft.timesheet !== null}
                actions={toggle(
                  draft.timesheet !== null,
                  () => setDraft({ ...draft, timesheet }),
                  () => setDraft({ ...draft, timesheet: null }),
                )}
              >
                {draft.timesheet && (
                  <TimesheetEditor
                    value={draft.timesheet}
                    onChange={(value) =>
                      setDraft({ ...draft, timesheet: value })
                    }
                  />
                )}
              </SheetRow>
              {familiesOrder.map((family) => [
                <tr key={family}>
                  <td
                    colSpan={3}
                    className="px-3 pt-5 pb-1 text-xs font-semibold tracking-wide uppercase"
                  >
                    {familyNames[family]}
                  </td>
                </tr>,
                ...parent.types
                  .filter((type) => type.family === family && !type.archived)
                  .map((type) => {
                    const choice = choiceOf(draft, type.id);
                    const entry = draft.entries[type.id];
                    return (
                      <SheetRow
                        key={type.id}
                        label={type.name}
                        inherited={entrySummary(
                          inheritedType(parent, type.id),
                          name,
                        )}
                        overridden={choice !== "inherit"}
                        withdrawn={choice === "withdraw"}
                        actions={
                          choice === "inherit" ? (
                            <>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() =>
                                  setDraft(
                                    chooseType(draft, parent, type, "set"),
                                  )
                                }
                              >
                                Override
                              </Button>
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() =>
                                  setDraft(
                                    chooseType(draft, parent, type, "withdraw"),
                                  )
                                }
                              >
                                Withdraw
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() =>
                                setDraft(
                                  chooseType(draft, parent, type, "inherit"),
                                )
                              }
                            >
                              Reset
                            </Button>
                          )
                        }
                      >
                        {entry !== undefined && entry !== "withdrawn" && (
                          <SettingsEditor
                            value={entry}
                            onChange={(value) =>
                              setDraft({
                                ...draft,
                                entries: {
                                  ...draft.entries,
                                  [type.id]: value,
                                },
                              })
                            }
                          />
                        )}
                      </SheetRow>
                    );
                  }),
              ])}
            </tbody>
          </table>
          <aside className="sticky top-0 flex w-72 shrink-0 flex-col gap-3 self-start">
            <h3 className="text-sm font-semibold">
              {changeCount(draft)} changes
            </h3>
            <ChangeList draft={draft} parent={parent} />
            <StatePanel draft={draft} />
          </aside>
        </div>
        <SheetFooter className="flex-row justify-end border-t">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onAdd}>
            Add Policy with {changeCount(draft)} changes
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Variant C: start from another Policy's own settings.

function VariantC(props: VariantProps) {
  const { title, parent, listed, draft, setDraft, onAdd, onClose } = props;
  const name = typeName(parent);
  const sources = listed.filter((policy) => policy.country !== null);
  const [sourceId, setSourceId] = useState<string>("");
  const [editing, setEditing] = useState<string | null>(null);
  const source = sources.find((policy) => policy.id === sourceId);
  const sourcePage = usePage(source && policyHref(source));
  const own = sourcePage?.stack.at(-1);

  // Picking a source fills the draft with everything it sets itself.
  useEffect(() => {
    if (!own) return;
    setDraft({
      leaveYear: own.leaveYear,
      holidays: own.holidays,
      timesheet: own.timesheet,
      entries: { ...own.entries },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own?.id]);

  const rows: {
    key: string;
    label: string;
    copied: string | undefined;
    inherited: string;
    on: boolean;
    toggle: (on: boolean) => void;
    editor?: ReactNode;
  }[] = [];
  if (own?.leaveYear) {
    const ownYear = own.leaveYear;
    rows.push({
      key: "leaveYear",
      label: "Leave year starts",
      copied: draft.leaveYear ? leaveYearText(draft.leaveYear) : undefined,
      inherited: leaveYearText(resolveLeaveYear(parent.stack).leaveYear),
      on: draft.leaveYear !== null,
      toggle: (on) => setDraft({ ...draft, leaveYear: on ? ownYear : null }),
      editor: draft.leaveYear && (
        <LeaveYearEditor
          value={draft.leaveYear}
          onChange={(value) => setDraft({ ...draft, leaveYear: value })}
        />
      ),
    });
  }
  if (own?.holidays) {
    const ownHolidays = own.holidays;
    rows.push({
      key: "holidays",
      label: "Holidays",
      copied: draft.holidays ? holidaysText(draft.holidays, name) : undefined,
      inherited: holidaysText(resolveHolidays(parent.stack).holidays, name),
      on: draft.holidays !== null,
      toggle: (on) => setDraft({ ...draft, holidays: on ? ownHolidays : null }),
      editor: draft.holidays && (
        <HolidaysEditor
          value={draft.holidays}
          types={parent.types}
          onChange={(value) => setDraft({ ...draft, holidays: value })}
        />
      ),
    });
  }
  if (own?.timesheet) {
    const ownTimesheet = own.timesheet;
    rows.push({
      key: "timesheet",
      label: "Timesheet",
      copied: draft.timesheet ? timesheetText(draft.timesheet) : undefined,
      inherited: timesheetText(resolveTimesheet(parent.stack).timesheet),
      on: draft.timesheet !== null,
      toggle: (on) =>
        setDraft({ ...draft, timesheet: on ? ownTimesheet : null }),
      editor: draft.timesheet && (
        <TimesheetEditor
          value={draft.timesheet}
          onChange={(value) => setDraft({ ...draft, timesheet: value })}
        />
      ),
    });
  }
  for (const type of parent.types) {
    const ownEntry = own?.entries[type.id];
    if (ownEntry === undefined) continue;
    const entry = draft.entries[type.id];
    const { [type.id]: _, ...rest } = draft.entries;
    rows.push({
      key: type.id,
      label: type.name,
      copied: entry === undefined ? undefined : entrySummary(entry, name),
      inherited: entrySummary(inheritedType(parent, type.id), name),
      on: entry !== undefined,
      toggle: (on) =>
        setDraft({
          ...draft,
          entries: on ? { ...rest, [type.id]: ownEntry } : rest,
        }),
      editor: entry !== undefined && entry !== "withdrawn" && (
        <SettingsEditor
          value={entry}
          onChange={(value) =>
            setDraft({
              ...draft,
              entries: { ...draft.entries, [type.id]: value },
            })
          }
        />
      ),
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
        onInteractOutside={keepSwitcherClickable}
      >
        <DialogHeader>
          <DialogTitle>Add the {title} Policy like another</DialogTitle>
          <DialogDescription className="text-[13px]">
            Copy what another Policy sets itself, then untick or tweak any of
            it. Anything not copied is {parent.name}’s.
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-3 text-sm font-medium">
          Start from
          <select
            className={cn(field, "w-72")}
            value={sourceId}
            onChange={(event) => {
              setSourceId(event.target.value);
              setEditing(null);
              if (!event.target.value) setDraft(emptyDraft);
            }}
          >
            <option value="">Nothing: inherit everything</option>
            {sources.map((policy) => (
              <option key={policy.id} value={policy.id}>
                {listedName(policy)} ({policy.workers} Workers)
              </option>
            ))}
          </select>
        </label>
        {source && !own && (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
        {own && rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {listedName(source!)} sets nothing itself: there’s nothing to copy.
          </p>
        )}
        {rows.length > 0 && (
          <ul className="flex flex-col divide-y rounded-md border">
            {rows.map((row) => (
              <li key={row.key} className="flex flex-col gap-2 px-3 py-2.5">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-label={`Copy ${row.label}`}
                    className="mt-1"
                    checked={row.on}
                    onChange={(event) => row.toggle(event.target.checked)}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">{row.label}</span>
                    {row.on ? (
                      <span className="text-sm">{row.copied}</span>
                    ) : null}
                    <span
                      className={cn(
                        "text-xs text-muted-foreground",
                        row.on && "line-through",
                      )}
                    >
                      {parent.name}: {row.inherited}
                    </span>
                  </div>
                  {row.on && row.editor && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        setEditing(editing === row.key ? null : row.key)
                      }
                    >
                      {editing === row.key ? "Done" : "Tweak"}
                    </Button>
                  )}
                </div>
                {editing === row.key && row.on && (
                  <div className="ml-7">{row.editor}</div>
                )}
              </li>
            ))}
          </ul>
        )}
        <StatePanel draft={draft} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onAdd}>
            {changeCount(draft) === 0
              ? "Add empty Policy"
              : `Add with ${changeCount(draft)} changes`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

/**
 * PROTOTYPE: "Set it up…" from Add a Policy, in the variant `?variant=`
 * names, the draft kept across a switch.
 */
export function AddPolicySetup({
  country,
  accountId,
  listed,
  accountName,
  onClose,
}: {
  country: string;
  accountId: string | null;
  accountName: string | undefined;
  listed: ListedPolicy[];
  onClose: () => void;
}) {
  const variant = usePrototypeVariant(setupVariants.map(({ key }) => key));
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [saved, setSaved] = useState(false);
  const page = usePage(parentHref(listed, country, accountId));
  const title =
    accountId === null
      ? placeName(country)
      : `${accountName ?? "Account"} in ${placeName(country)}`;
  if (!page) return null;
  const parent: Parent = {
    name: page.stack.at(-1)?.name ?? "Default",
    stack: page.stack,
    types: page.types,
  };
  if (saved) {
    return (
      <Saved draft={draft} parent={parent} title={title} onClose={onClose} />
    );
  }
  const props: VariantProps = {
    title,
    parent,
    listed,
    draft,
    setDraft,
    onAdd: () => setSaved(true),
    onClose,
  };
  return variant === "B" ? (
    <VariantB {...props} />
  ) : variant === "C" ? (
    <VariantC {...props} />
  ) : (
    <VariantA {...props} />
  );
}
