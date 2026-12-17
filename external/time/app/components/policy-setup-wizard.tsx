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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";

import type { ListedPolicy, PolicySetup } from "../data/policies.server";
import type { PolicyPageData } from "../data/policy-page.server";
import {
  countsPerLeaveYearIn,
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
  resolveType,
} from "../lib/effective-policy";
import { tickClass } from "../lib/dialog-form";
import {
  entrySummary,
  familyNames,
  holidaysText,
  leaveYearText,
  policyHref,
  timesheetText,
  type Family,
  type Type,
} from "../lib/policies";
import type { PolicyFormResult } from "../lib/policy-forms";
import { FormError } from "./policy-dialogs/dialog-parts";
import { HolidaysDialog } from "./policy-dialogs/holidays-dialog";
import { LeaveYearDialog } from "./policy-dialogs/leave-year-dialog";
import { TimesheetDialog } from "./policy-dialogs/timesheet-dialog";
import { TypeSettingsDialog } from "./policy-dialogs/type-settings-dialog";
import type { GridLayer } from "./policy-grid";

/** A Policy set up with nothing: it inherits everything, as Add makes it. */
const nothing: PolicySetup = {
  leaveYear: null,
  holidays: null,
  timesheet: null,
  entries: {},
};

/** The wizard's steps, in order. */
const steps = [
  "Start",
  "Base Policy",
  familyNames.leave,
  familyNames.absence,
  "Review",
] as const;

/** Each step's Family, for the steps that list Types. */
const stepFamilies: Partial<Record<number, Family>> = {
  2: "leave",
  3: "absence",
};

/** A Country's name, or its code for one the platform doesn't know. */
const placeName = (country: string) =>
  isCountry(country) ? countryName(country) : country;

/** A listed Policy's name: "Netherlands", "Acme in Netherlands". */
const listedName = (policy: ListedPolicy) =>
  policy.accountId === null
    ? placeName(policy.country ?? "")
    : `${policy.accountName ?? "Unknown account"} in ${placeName(policy.country ?? "")}`;

/** A Policy page's data, from the Default's loader or a layer's. */
type Loaded = PolicyPageData | { name: string; page?: PolicyPageData };

/** The page data of the Policy at `href`, once loaded, or none for no `href`. */
function usePolicyPage(href: string | undefined) {
  const fetcher = useFetcher<Loaded>();
  const { load } = fetcher;
  useEffect(() => {
    if (href) void load(href);
  }, [href, load]);
  const loaded = href ? fetcher.data : undefined;
  if (!loaded) return undefined;
  return "stack" in loaded ? loaded : loaded.page;
}

/**
 * The address of the Policy a new one at `country`'s layer, or
 * `accountId`'s in it, sits under: its Country's when there is one in
 * `listed`, else the Default's, as a new Country Policy under an Account
 * Policy starts empty.
 */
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
    : policyHref({ country: null, accountId: null });
}

/**
 * What `source`, another Policy, sets itself, as a setup for a new Policy
 * at an Account's layer or not: a Type it withdraws only a Country Policy
 * may withdraw, and an Archived Type no Policy newly sets.
 */
function copied(source: GridLayer, types: Type[], account: boolean) {
  const archived = new Set(
    types.filter((type) => type.archived).map(({ id }) => id),
  );
  return {
    leaveYear: source.leaveYear,
    holidays: source.holidays,
    timesheet: source.timesheet,
    entries: Object.fromEntries(
      Object.entries(source.entries).filter(
        ([typeId, entry]) =>
          !archived.has(typeId) && !(account && entry === "withdrawn"),
      ),
    ),
  } satisfies PolicySetup;
}

/** How many settings `setup` changes. */
const changeCount = (setup: PolicySetup) =>
  [setup.leaveYear, setup.holidays, setup.timesheet].filter(Boolean).length +
  Object.keys(setup.entries).length;

/**
 * One setting in a step: what the new Policy inherits, or what it's
 * changed to with what it inherits struck through; Change, or Edit once
 * it's set, which opens its dialog in front of the wizard; Withdraw,
 * where it may be withdrawn and isn't; and once changed, Use the parent.
 */
function SettingRow({
  label,
  inherited,
  changed,
  parentName,
  onEdit,
  onKeep,
  withdrawn = false,
  onWithdraw,
  withdrawRefusal,
}: {
  label: string;
  inherited: string;
  /** What it's changed to, if it is. */
  changed: string | undefined;
  parentName: string;
  onEdit: () => void;
  onKeep: () => void;
  /** Whether it's withdrawn here, so Change sets it afresh. */
  withdrawn?: boolean;
  /**
   * Withdraws it, for a Type: its Withdraw shows, and with `withdrawRefusal`
   * shows disabled, saying why.
   */
  onWithdraw?: () => void;
  withdrawRefusal?: string;
}) {
  return (
    <li
      aria-label={label}
      className={cn(
        "flex flex-col gap-2 rounded-md border p-3",
        changed !== undefined && "border-primary/40 bg-primary/5",
      )}
    >
      {/* Its name, with its buttons top right; what it is spans below. */}
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 flex-1 self-center text-sm font-medium">
          {label}
        </span>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            {changed === undefined || withdrawn ? "Change" : "Edit"}
          </Button>
          {onWithdraw && !withdrawn && (
            // A disabled button shows no title, so its wrapper does.
            <span title={withdrawRefusal}>
              <Button
                size="sm"
                variant="outline"
                disabled={withdrawRefusal !== undefined}
                aria-description={withdrawRefusal}
                onClick={onWithdraw}
              >
                Withdraw
              </Button>
            </span>
          )}
          {changed !== undefined && (
            <Button size="sm" variant="ghost" onClick={onKeep}>
              Use {parentName}
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-0.5">
        {changed !== undefined && <span className="text-sm">{changed}</span>}
        <span
          className={cn(
            "text-xs text-muted-foreground",
            changed !== undefined && "line-through",
          )}
        >
          {parentName}: {inherited}
        </span>
      </div>
    </li>
  );
}

/**
 * Adds the Policy at `country`'s layer, or `accountId`'s in it, set up in
 * one go: a wizard that starts from nothing or from what another Policy
 * sets itself, then takes its Leave year, Holidays and Timesheet, then its
 * Leave and Absence Types, each Kept from the Policy above, Changed in
 * the real dialog's fields, which the action checks as each is done, or,
 * in a Country Policy, Withdrawn; then reviews the changes and adds it,
 * all of them in one go or none.
 */
export function PolicySetupWizard({
  country,
  accountId,
  title,
  listed,
  onClose,
}: {
  country: string;
  accountId: string | null;
  /** The new Policy's name: "Portugal", "Acme in Portugal". */
  title: string;
  listed: ListedPolicy[];
  onClose: () => void;
}) {
  const id = useId();
  const page = usePolicyPage(parentHref(listed, country, accountId));
  const [step, setStep] = useState(0);
  const [setup, setSetup] = useState<PolicySetup>(nothing);
  const [editing, setEditing] = useState<string>();
  const [sourceId, setSourceId] = useState<string>();
  const source = listed.find((policy) => policy.id === sourceId);
  const sourcePage = usePolicyPage(source && policyHref(source));
  const sourceLayer = sourcePage?.stack.at(-1);
  const account = accountId !== null;

  // Choosing a Policy to start from copies what it sets itself, once loaded.
  const copiedFrom = useRef<string>(undefined);
  useEffect(() => {
    if (!sourceLayer || !page || copiedFrom.current === sourceLayer.id) return;
    copiedFrom.current = sourceLayer.id;
    setSetup(copied(sourceLayer, page.types, account));
  }, [sourceLayer, page, account]);

  const adder = useFetcher<PolicyFormResult>();
  const adding = adder.state !== "idle";
  const refusal =
    adder.data && "errors" in adder.data ? adder.data.errors.form : undefined;
  // Added, the action goes to the new Policy's page, and the wizard closes.
  const submitted = useRef(false);
  useEffect(() => {
    if (adding) submitted.current = true;
    else if (submitted.current && refusal === undefined) onClose();
  }, [adding, refusal, onClose]);

  const action = policyHref({ country, accountId });
  const parentStack = page?.stack ?? [];
  const parentName = parentStack.at(-1)?.name ?? "Default";
  const types = (page?.types ?? []).filter((type) => !type.archived);
  const typeName = (typeId: string) =>
    page?.types.find((type) => type.id === typeId)?.name;
  const policy: GridLayer = {
    id: "new",
    version: 0,
    country: country as GridLayer["country"],
    accountId,
    name: title,
    standardDay: null,
    fullTimeWeek: null,
    ...setup,
  };
  const stack = [...parentStack, policy];
  const edit = (part: string) => () => setEditing(part);
  const stopEditing = () => setEditing(undefined);
  const closing = (open: boolean) => {
    if (!open) stopEditing();
  };
  const editingType = types.find((type) => type.id === editing);
  const set = (patch: Partial<PolicySetup>) => {
    setSetup((current) => ({ ...current, ...patch }));
    setEditing(undefined);
  };
  const setEntry = (typeId: string, entry: PolicySetup["entries"][string]) =>
    setSetup((current) => ({
      ...current,
      entries: { ...current.entries, [typeId]: entry },
    }));
  const keepEntry = (typeId: string) =>
    setSetup((current) => {
      const entries = Object.fromEntries(
        Object.entries(current.entries).filter(([kept]) => kept !== typeId),
      );
      return { ...current, entries };
    });

  const inheritedLeaveYear =
    parentStack.length > 0
      ? resolveLeaveYear(parentStack).leaveYear
      : undefined;
  const inheritedHolidays = resolveHolidays(parentStack).holidays;
  const inheritedTimesheet = resolveTimesheet(parentStack).timesheet;

  /** Every change, with what it replaces, for the review. */
  const changes = [
    setup.leaveYear &&
      inheritedLeaveYear && {
        what: "Leave year starts",
        now: leaveYearText(setup.leaveYear),
        was: leaveYearText(inheritedLeaveYear),
      },
    setup.holidays && {
      what: "Holidays",
      now: holidaysText(setup.holidays, typeName),
      was: holidaysText(inheritedHolidays, typeName),
    },
    setup.timesheet && {
      what: "Timesheet",
      now: timesheetText(setup.timesheet),
      was: timesheetText(inheritedTimesheet),
    },
    ...types
      .filter((type) => setup.entries[type.id] !== undefined)
      .map((type) => ({
        what: type.name,
        now: entrySummary(setup.entries[type.id], typeName),
        was: entrySummary(
          resolveType(parentStack, type.id)?.settings,
          typeName,
        ),
      })),
  ].filter((change) => !!change);

  const last = steps.length - 1;
  const family = stepFamilies[step];
  const familyTypes = family
    ? types.filter((type) => type.family === family)
    : [];
  // More than four Types show in two columns, the dialog wider for them.
  const twoColumns = familyTypes.length > 4;
  const sources = listed.filter(
    (listedPolicy) => listedPolicy.country !== null,
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn(
          "max-h-[90vh] overflow-y-auto sm:max-w-2xl",
          twoColumns && "sm:max-w-4xl",
        )}
      >
        <DialogHeader>
          <DialogTitle>Set up the {title} Policy</DialogTitle>
          <DialogDescription className="text-[13px]">
            Everything starts as {parentName}’s. Change only what differs: the
            rest follows {parentName} when it changes.
          </DialogDescription>
        </DialogHeader>
        <nav aria-label="Steps">
          <ol className="flex flex-wrap items-center gap-1 text-sm">
            {steps.map((name, index) => (
              <li key={name} className="flex items-center gap-1">
                <button
                  type="button"
                  aria-current={index === step ? "step" : undefined}
                  disabled={!page || editing !== undefined}
                  onClick={() => setStep(index)}
                  className={cn(
                    "flex items-center gap-2 rounded-full py-1.5 pr-2.5 pl-2 disabled:opacity-60",
                    index === step
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full border text-xs",
                      index === step && "border-primary-foreground",
                    )}
                  >
                    {index < step ? (
                      <CheckIcon className="size-3.5" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  {name}
                </button>
                {index < last && (
                  <span aria-hidden className="h-px w-3 bg-border" />
                )}
              </li>
            ))}
          </ol>
        </nav>
        {!page ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <section aria-label={steps[step]} className="flex flex-col gap-3">
            {step === 0 && (
              <fieldset className="flex flex-col gap-3">
                <legend className="sr-only">Start from</legend>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`${id}-start`}
                    className={tickClass}
                    checked={sourceId === undefined}
                    onChange={() => {
                      setSourceId(undefined);
                      copiedFrom.current = undefined;
                      setSetup(nothing);
                    }}
                  />
                  Nothing: everything as {parentName}’s
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name={`${id}-start`}
                      className={tickClass}
                      checked={sourceId !== undefined}
                      disabled={sources.length === 0}
                      onChange={() => setSourceId(sources[0]?.id)}
                    />
                    A copy of what another Policy sets itself
                  </label>
                  {sourceId !== undefined && (
                    <Select value={sourceId} onValueChange={setSourceId}>
                      <SelectTrigger
                        aria-label="Policy to copy"
                        className="w-64"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {sources.map((listedPolicy) => (
                          <SelectItem
                            key={listedPolicy.id}
                            value={listedPolicy.id}
                          >
                            {listedName(listedPolicy)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                {source && (
                  <p className="text-sm text-muted-foreground">
                    {!sourceLayer
                      ? "Loading…"
                      : changeCount(setup) === 0
                        ? `${listedName(source)} sets nothing itself: there’s nothing to copy.`
                        : `Copies ${changeCount(setup)} ${changeCount(setup) === 1 ? "setting" : "settings"} from ${listedName(source)}. Change or drop any of them in the next steps.`}
                  </p>
                )}
              </fieldset>
            )}
            {step === 1 && inheritedLeaveYear && (
              <ul className="flex flex-col gap-2">
                <SettingRow
                  label="Leave year starts"
                  inherited={leaveYearText(inheritedLeaveYear)}
                  changed={
                    setup.leaveYear ? leaveYearText(setup.leaveYear) : undefined
                  }
                  parentName={parentName}
                  onEdit={edit("leaveYear")}
                  onKeep={() => set({ leaveYear: null })}
                />
                <SettingRow
                  label="Holidays"
                  inherited={holidaysText(inheritedHolidays, typeName)}
                  changed={
                    setup.holidays
                      ? holidaysText(setup.holidays, typeName)
                      : undefined
                  }
                  parentName={parentName}
                  onEdit={edit("holidays")}
                  onKeep={() => set({ holidays: null })}
                />
                <SettingRow
                  label="Timesheet"
                  inherited={timesheetText(inheritedTimesheet)}
                  changed={
                    setup.timesheet ? timesheetText(setup.timesheet) : undefined
                  }
                  parentName={parentName}
                  onEdit={edit("timesheet")}
                  onKeep={() => set({ timesheet: null })}
                />
              </ul>
            )}
            {family && (
              <ul className={cn("grid gap-2", twoColumns && "sm:grid-cols-2")}>
                {familyTypes.map((type) => {
                  const entry = setup.entries[type.id];
                  const above = resolveType(parentStack, type.id);
                  return (
                    <SettingRow
                      key={type.id}
                      label={type.name}
                      inherited={entrySummary(above?.settings, typeName)}
                      changed={
                        entry === undefined
                          ? undefined
                          : entry === "withdrawn"
                            ? "Withdrawn here"
                            : entrySummary(entry, typeName)
                      }
                      parentName={parentName}
                      onEdit={edit(type.id)}
                      onKeep={() => keepEntry(type.id)}
                      withdrawn={entry === "withdrawn"}
                      onWithdraw={() => setEntry(type.id, "withdrawn")}
                      withdrawRefusal={
                        account
                          ? "Only a Country Policy can withdraw a Type"
                          : !above
                            ? `${parentName} doesn’t offer it: there’s nothing to withdraw`
                            : undefined
                      }
                    />
                  );
                })}
              </ul>
            )}
            {step === last && (
              <>
                <p className="text-sm">
                  Adds the {title} Policy, under {parentName},{" "}
                  {changes.length === 0
                    ? "changing nothing: it inherits everything, as Add makes it."
                    : "with:"}
                </p>
                {changes.length > 0 && (
                  <ul
                    aria-label="Changes"
                    className="flex flex-col divide-y rounded-md border"
                  >
                    {changes.map((change) => (
                      <li
                        key={change.what}
                        className="flex flex-col gap-0.5 px-3 py-2"
                      >
                        <span className="text-sm font-medium">
                          {change.what}
                        </span>
                        <span className="text-sm">{change.now}</span>
                        <span className="text-xs text-muted-foreground line-through">
                          {change.was}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <FormError>{refusal}</FormError>
              </>
            )}
          </section>
        )}
        <DialogFooter className="sm:justify-between">
          <span className="self-center text-xs text-muted-foreground">
            {changeCount(setup) === 1
              ? "1 change"
              : `${changeCount(setup)} changes`}
          </span>
          <div className="flex gap-2">
            {step > 0 && (
              <Button
                variant="ghost"
                disabled={editing !== undefined}
                onClick={() => setStep(step - 1)}
              >
                Back
              </Button>
            )}
            {step < last ? (
              <Button
                disabled={!page || editing !== undefined}
                onClick={() => setStep(step + 1)}
              >
                Next
              </Button>
            ) : (
              <Button
                disabled={adding}
                onClick={() =>
                  void adder.submit(
                    { intent: "add-policy", setup: JSON.stringify(setup) },
                    { method: "post", action },
                  )
                }
              >
                Add Policy
              </Button>
            )}
          </div>
        </DialogFooter>
        {/* Each setting's own dialog, in front of the wizard, checking its
            fields as the action would and writing nothing. */}
        {page && inheritedLeaveYear && (
          <>
            <LeaveYearDialog
              policy={policy}
              above={resolveLeaveYear(parentStack)}
              open={editing === "leaveYear"}
              onOpenChange={closing}
              check={{ action, done: (leaveYear) => set({ leaveYear }) }}
            />
            <HolidaysDialog
              policy={policy}
              above={resolveHolidays(parentStack)}
              types={types.filter((type) =>
                countsPerLeaveYearIn(stack, type.id),
              )}
              typeName={typeName}
              open={editing === "holidays"}
              onOpenChange={closing}
              check={{ action, done: (holidays) => set({ holidays }) }}
            />
            <TimesheetDialog
              policy={policy}
              above={resolveTimesheet(parentStack)}
              today={page.today}
              open={editing === "timesheet"}
              onOpenChange={closing}
              check={{ action, done: (timesheet) => set({ timesheet }) }}
            />
          </>
        )}
        {editingType && (
          <TypeSettingsDialog
            type={editingType}
            policy={policy}
            entry={setup.entries[editingType.id]}
            above={resolveType(parentStack, editingType.id)}
            typeName={typeName}
            open
            onOpenChange={closing}
            check={{
              action,
              done: (settings) => {
                setEntry(editingType.id, settings);
                stopEditing();
              },
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
