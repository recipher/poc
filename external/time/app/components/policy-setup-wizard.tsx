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
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import type { ListedPolicy } from "../data/policies-data";
import {
  countsPerLeaveYearIn,
  isAtLayer,
  isUnderCountrys,
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
  resolveType,
  scalesUpIn,
} from "../lib/effective-policy";
import { accountsSetting, notReachedBy, replacedBy } from "../lib/hidden-types";
import { previewedTypesIn } from "../lib/leave-year-preview";
import { typedLeaveYearOf } from "../lib/leave-year-setting";
import { familyNames, type Family } from "../lib/policies";
import { waitingPeriodNotesIn } from "../lib/waiting-period-note";
import { HolidaysDialog } from "./policy-dialogs/holidays-dialog";
import { LeaveYearDialog } from "./policy-dialogs/leave-year-dialog";
import { TimesheetDialog } from "./policy-dialogs/timesheet-dialog";
import { StepsDialog } from "./policy-dialogs/steps-dialog";
import { TypeSettingsDialog } from "./policy-dialogs/type-settings-dialog";
import { StickyFoot } from "./policy-dialogs/dialog-parts";
import { WaitingPeriodNotes } from "./policy-dialogs/waiting-period-notes";
import { CountryTemplateNote } from "./country-template-note";
import { NotReachedNote } from "./not-reached";
import type { GridLayer } from "./policy-grid";
import { BasePolicyStep } from "./policy-setup/base-policy-step";
import { copiedUnitNote } from "./policy-setup/copied-policy";
import { ReviewStep } from "./policy-setup/review-step";
import { StartStep } from "./policy-setup/start-step";
import { TypesStep } from "./policy-setup/types-step";
import {
  changeCount,
  usePolicySetup,
  stepsPart,
} from "./policy-setup/use-policy-setup";
import { useLeaveYearsMoving } from "../lib/use-leave-years-moving";
import { useSetupSwitching } from "../lib/use-setup-switching";
import { inText, possessive } from "../lib/place-names";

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

/**
 * Adds or, where one there sets nothing, sets up the Policy at `country`'s layer, or its `region`'s or `accountId`'s
 * in it or for that Region, set up in one go: a wizard that starts from nothing, from the Country's template or
 * from what another Policy sets itself, then takes its Leave year, Holidays and Timesheet, then its
 * Leave and Absence Types, each Kept from the Policy above, Changed in
 * the real dialog's fields, which the action checks as each is done, or,
 * in a Country's or a Region's Policy, Withdrawn; then reviews the changes and adds it,
 * all of them in one go or none.
 */
export function PolicySetupWizard({
  country,
  region,
  accountId,
  title,
  listed,
  fromTemplate,
  onClose,
}: {
  country: string;
  region: string | null;
  accountId: string | null;
  /** The new Policy's name: "Portugal", "California", "Acme in Portugal". */
  title: string;
  listed: ListedPolicy[];
  /** Whether it opens with the Country's or Region's template chosen, where it has one. */
  fromTemplate?: boolean;
  onClose: () => void;
}) {
  const {
    page,
    setup,
    copiedUnits,
    editing,
    edit,
    stopEditing,
    fresh,
    template,
    startFromTemplate,
    sourceId,
    copyFrom,
    source,
    sourceLayer,
    startFromNothing,
    set,
    setEntry,
    keepEntry,
    action,
    adding,
    refusal,
    sent,
    submit,
  } = usePolicySetup({
    country,
    region,
    accountId,
    listed,
    ...(fromTemplate && { fromTemplate }),
    onClose,
  });
  const [step, setStep] = useState(0);
  const account = accountId !== null;
  const there = listed.some(isAtLayer({ country, region, accountId }));

  const parentStack = page?.stack ?? [];
  // An Account's Policy for a Region sits under two, neither's page showing
  // what they come to together: its Region's and its own for the Country.
  const between = parentStack.filter(isUnderCountrys);
  const parentName =
    between.map(({ name }) => name).join(" and ") ||
    (parentStack.at(-1)?.name ?? "Default");
  /** Whose a setting `from` a Policy above is said to be: under two, the one that set it. */
  const nameAbove = (from: GridLayer | undefined) =>
    between.length > 1 && from ? from.name : parentName;
  // With those a template adds, in their places by name.
  const everyType = [
    ...(page?.types ?? []),
    ...(template?.setup.newTypes ?? []).map((type) => ({
      ...type,
      archived: false,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const types = everyType.filter((type) => !type.archived);
  const typeName = (typeId: string) =>
    everyType.find((type) => type.id === typeId)?.name;
  const unitNote = (typeId: string) =>
    copiedUnitNote(copiedUnits, typeId, parentStack, parentName);
  const policy: GridLayer = {
    id: "new",
    version: 0,
    country: country as GridLayer["country"],
    region,
    accountId,
    name: title,
    standardDay: null,
    fullTimeWeek: null,
    template: null,
    templateDealtWith: null,
    ...setup,
  };
  const stack = [...parentStack, policy];
  const closing = (open: boolean) => {
    if (!open) stopEditing();
  };
  const editingType = types.find((type) => type.id === editing);
  const editingSteps = types.find(({ id }) => stepsPart(id) === editing);

  const inheritedLeaveYear =
    parentStack.length > 0
      ? resolveLeaveYear(parentStack).leaveYear
      : undefined;
  // Told before it's added, however its Leave year was chosen.
  const moving = useLeaveYearsMoving({
    now: inheritedLeaveYear,
    typed:
      step === steps.length - 1 && setup.leaveYear
        ? typedLeaveYearOf(setup.leaveYear)
        : undefined,
    action,
  });
  // One that sets nothing is there to set up as if it weren't.
  const others = listed.filter((other) => !isAtLayer(policy)(other));
  const replaces = replacedBy(others, policy);
  const switching = useSetupSwitching({
    setup: sent,
    parentStack,
    types,
    replaces,
    reviewing: step === steps.length - 1,
    action,
  });
  const holidaysAbove = resolveHolidays(parentStack);
  const inheritedHolidays = holidaysAbove.holidays;
  const timesheetAbove = resolveTimesheet(parentStack);
  const inheritedTimesheet = timesheetAbove.timesheet;

  const last = steps.length - 1;
  const family = stepFamilies[step];
  const familyTypes = family
    ? types.filter((type) => type.family === family)
    : [];
  // Where the Leave year is set, of every Type; with the Types, of theirs.
  const notes =
    page && (step === 1 || family)
      ? waitingPeriodNotesIn(stack, family ? familyTypes : types)
      : [];
  // More than four Types show in two columns, the dialog wider for them.
  const twoColumns = familyTypes.length > 4;
  const sources = others.filter(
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
            Everything starts as {possessive(parentName)}. Change only what
            differs: the rest follows {inText(parentName)} when it changes.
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
              <StartStep
                parentName={parentName}
                title={title}
                template={fresh?.template}
                noTemplate={fresh?.noTemplate}
                adopting={template !== undefined}
                onTemplate={startFromTemplate}
                sources={sources}
                sourceId={sourceId}
                source={source}
                sourceLayer={sourceLayer}
                setup={setup}
                onSource={copyFrom}
                onNothing={startFromNothing}
              />
            )}
            {step === 1 && inheritedLeaveYear && (
              <BasePolicyStep
                setup={setup}
                inherited={{
                  leaveYear: inheritedLeaveYear,
                  holidays: inheritedHolidays,
                  timesheet: inheritedTimesheet,
                }}
                typeName={typeName}
                namesAbove={{
                  leaveYear: nameAbove(resolveLeaveYear(parentStack).from),
                  holidays: nameAbove(holidaysAbove.from),
                  timesheet: nameAbove(timesheetAbove.from),
                }}
                edit={edit}
                set={set}
              />
            )}
            {family && (
              <TypesStep
                types={familyTypes}
                twoColumns={twoColumns}
                setup={setup}
                parentStack={parentStack}
                typeName={typeName}
                nameAbove={nameAbove}
                unitNote={unitNote}
                notReached={(typeId) => accountsSetting(listed, policy, typeId)}
                account={account}
                edit={edit}
                keepEntry={keepEntry}
                setEntry={setEntry}
              />
            )}
            <WaitingPeriodNotes notes={notes} />
            {step === last && (
              <ReviewStep
                title={title}
                setup={setup}
                reaches={fresh?.reaches}
                inherited={{
                  leaveYear: inheritedLeaveYear,
                  holidays: inheritedHolidays,
                  timesheet: inheritedTimesheet,
                }}
                moving={moving}
                switching={switching}
                types={types}
                parentStack={parentStack}
                typeName={typeName}
                parentName={parentName}
                unitNote={unitNote}
                refusal={refusal}
                there={there}
                notReached={notReachedBy(
                  listed,
                  policy,
                  Object.keys(setup.entries),
                )}
              >
                <CountryTemplateNote
                  layer={policy}
                  listed={listed}
                  hasTemplate={fresh?.countryHasTemplate ?? false}
                />
                <NotReachedNote
                  listed={listed}
                  region={policy}
                  only={Object.keys(setup.entries)}
                />
              </ReviewStep>
            )}
          </section>
        )}
        <StickyFoot>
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
                  disabled={adding || moving.counting || switching.working}
                  onClick={submit}
                >
                  {there ? "Save Policy" : "Add Policy"}
                </Button>
              )}
            </div>
          </DialogFooter>
        </StickyFoot>
        {/* Each setting's own dialog, in front of the wizard, checking its
            fields as the action would and writing nothing. */}
        {page && inheritedLeaveYear && (
          <>
            <LeaveYearDialog
              policy={policy}
              above={resolveLeaveYear(parentStack)}
              types={previewedTypesIn(stack, types)}
              today={page.today}
              open={editing === "leaveYear"}
              onOpenChange={closing}
              check={{ action, done: (leaveYear) => set({ leaveYear }) }}
            />
            <HolidaysDialog
              policy={policy}
              above={holidaysAbove}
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
              above={timesheetAbove}
              today={page.today}
              open={editing === "timesheet"}
              onOpenChange={closing}
              check={{ action, done: (timesheet) => set({ timesheet }) }}
            />
          </>
        )}
        {editingSteps && (
          <StepsDialog
            type={editingSteps}
            policy={policy}
            entry={setup.entries[editingSteps.id]}
            above={resolveType(parentStack, editingSteps.id)}
            open
            onOpenChange={closing}
            check={{
              action,
              done: (settings) => {
                setEntry(editingSteps.id, settings);
                stopEditing();
              },
            }}
          />
        )}
        {editingType && (
          <TypeSettingsDialog
            type={editingType}
            policy={policy}
            entry={setup.entries[editingType.id]}
            above={resolveType(parentStack, editingType.id)}
            typeName={typeName}
            types={types}
            leaveYear={resolveLeaveYear(stack).leaveYear}
            yearsScaleUp={scalesUpIn(stack, types)}
            replaces={replaces.includes(editingType.id)}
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
