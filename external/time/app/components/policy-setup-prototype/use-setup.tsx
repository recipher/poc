/**
 * PROTOTYPE, throwaway: what today's wizard works out (`PolicySetupWizard`),
 * as one list of settings each variant lays out its own way, and the real
 * form of any one of them, shown in the page.
 */
import type { ReactNode } from "react";

import type { ListedPolicy } from "../../data/policies-data";
import {
  countsPerLeaveYearIn,
  inOwnUnit,
  isAtLayer,
  isUnderCountrys,
  type LayerAddress,
  resolveHolidays,
  resolveLeaveYear,
  resolveTimesheet,
  resolveType,
  scalesUpIn,
  unitIn,
} from "../../lib/effective-policy";
import {
  accountsSetting,
  notReachedBy,
  replacedBy,
} from "../../lib/hidden-types";
import { previewedTypesIn } from "../../lib/leave-year-preview";
import { leaveYearText, typedLeaveYearOf } from "../../lib/leave-year-setting";
import { atStart, inText } from "../../lib/place-names";
import {
  entrySummary,
  type Family,
  holidaysText,
  timesheetText,
} from "../../lib/policies";
import { saysTheSame, stepsText } from "../../lib/steps-text";
import { useLeaveYearsMoving } from "../../lib/use-leave-years-moving";
import { useSetupSwitching } from "../../lib/use-setup-switching";
import { waitingPeriodNotesIn } from "../../lib/waiting-period-note";
import { CountryTemplateNote } from "../country-template-note";
import { NotReachedNote } from "../not-reached";
import { InlineFormsContext } from "../policy-dialogs/dialog-parts";
import { HolidaysDialog } from "../policy-dialogs/holidays-dialog";
import { LeaveYearDialog } from "../policy-dialogs/leave-year-dialog";
import { StepsDialog } from "../policy-dialogs/steps-dialog";
import { TimesheetDialog } from "../policy-dialogs/timesheet-dialog";
import { TypeSettingsDialog } from "../policy-dialogs/type-settings-dialog";
import type { GridLayer } from "../policy-grid";
import { copiedUnitNote } from "../policy-setup/copied-policy";
import { ReviewStep } from "../policy-setup/review-step";
import { StartStep } from "../policy-setup/start-step";
import { stepsPart, usePolicySetup } from "../policy-setup/use-policy-setup";

/** One setting of the Policy being set up. */
export interface Setting {
  /** What `edit` takes: "leaveYear", a Type's id, or its Steps' part. */
  part: string;
  label: string;
  group: "base" | Family;
  /** Whose it is where it isn't set here, and what that comes to. */
  parentName: string;
  inherited: string;
  /** What it's set to here, if it is. */
  changed: string | undefined;
  /** Set here, but to what it would be anyway. */
  same: boolean;
  withdrawn: boolean;
  keep: () => void;
  /** Withdraws a Type; nothing for a setting that can't be. */
  withdraw?: () => void;
  withdrawRefusal?: string | undefined;
  notes: string[];
  /** A Type's Steps, where it counts per Leave year. */
  steps?: { part: string; text: string } | undefined;
}

export type Setup = NonNullable<ReturnType<typeof useSetup>["ready"]>;

export function useSetup({
  layer,
  listed,
  title,
  fromTemplate,
  reviewing,
}: {
  layer: LayerAddress<string>;
  listed: ListedPolicy[];
  title: string;
  fromTemplate: boolean;
  /** Whether what adding it would do shows now, so has to be worked out. */
  reviewing: boolean;
}) {
  const state = usePolicySetup({
    country: layer.country!,
    region: layer.region,
    accountId: layer.accountId,
    listed,
    fromTemplate,
    onClose: () => undefined,
  });
  const { page, setup, fresh, template, action, set, setEntry, keepEntry } =
    state;
  const parentStack = page?.stack ?? [];
  const between = parentStack.filter(isUnderCountrys);
  const parentName =
    between.map(({ name }) => name).join(" and ") ||
    (parentStack.at(-1)?.name ?? "Default");
  const nameAbove = (from: GridLayer | undefined) =>
    between.length > 1 && from ? from.name : parentName;
  const everyType = [
    ...(page?.types ?? []),
    ...(template?.setup.newTypes ?? []).map((type) => ({
      ...type,
      archived: false,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const types = everyType.filter((type) => !type.archived);
  const typeName = (id: string) => everyType.find((t) => t.id === id)?.name;
  const unitNote = (id: string) =>
    copiedUnitNote(state.copiedUnits, id, parentStack, parentName);
  const policy = {
    id: "new",
    version: 0,
    ...layer,
    name: title,
    standardDay: null,
    fullTimeWeek: null,
    template: null,
    templateDealtWith: null,
    ...setup,
  } as GridLayer;
  const stack = [...parentStack, policy];
  const leaveYearAbove =
    parentStack.length > 0 ? resolveLeaveYear(parentStack) : undefined;
  const moving = useLeaveYearsMoving({
    now: leaveYearAbove?.leaveYear,
    typed:
      reviewing && setup.leaveYear
        ? typedLeaveYearOf(setup.leaveYear)
        : undefined,
    action,
  });
  const others = listed.filter((other) => !isAtLayer(policy)(other));
  const replaces = replacedBy(others, policy);
  const switching = useSetupSwitching({
    setup: state.sent,
    parentStack,
    types,
    replaces,
    reviewing,
    action,
  });
  const holidaysAbove = resolveHolidays(parentStack);
  const timesheetAbove = resolveTimesheet(parentStack);

  if (!page || !leaveYearAbove) return { state, ready: undefined };

  const base = (
    part: "leaveYear" | "holidays" | "timesheet",
    label: string,
    from: GridLayer | undefined,
    inherited: string,
    changed: string | undefined,
  ): Setting => ({
    part,
    label,
    group: "base",
    parentName: nameAbove(from),
    inherited,
    changed,
    same: changed === inherited,
    withdrawn: false,
    keep: () => set({ [part]: null }),
    notes: [],
  });

  const settings: Setting[] = [
    base(
      "leaveYear",
      "Leave year starts",
      leaveYearAbove.from,
      leaveYearText(leaveYearAbove.leaveYear),
      setup.leaveYear ? leaveYearText(setup.leaveYear) : undefined,
    ),
    base(
      "holidays",
      "Holidays",
      holidaysAbove.from as GridLayer | undefined,
      holidaysText(holidaysAbove.holidays, typeName),
      setup.holidays ? holidaysText(setup.holidays, typeName) : undefined,
    ),
    base(
      "timesheet",
      "Timesheet",
      timesheetAbove.from as GridLayer | undefined,
      timesheetText(timesheetAbove.timesheet),
      setup.timesheet ? timesheetText(setup.timesheet) : undefined,
    ),
    ...types.map((type): Setting => {
      const own = setup.entries[type.id];
      const entry = own && inOwnUnit(own, unitIn(parentStack, type.id));
      const above = resolveType(parentStack, type.id);
      const settings = entry ?? above?.settings;
      const unreached = accountsSetting(listed, policy, type.id);
      return {
        part: type.id,
        label: type.name,
        group: type.family,
        parentName: nameAbove(above?.from),
        inherited: entrySummary(above?.settings, typeName),
        changed:
          entry === undefined
            ? undefined
            : entry === "withdrawn"
              ? "Withdrawn here"
              : entrySummary(entry, typeName),
        same:
          entry !== undefined && saysTheSame(entry, above?.settings, typeName),
        withdrawn: entry === "withdrawn",
        keep: () => keepEntry(type.id),
        withdraw: () => setEntry(type.id, "withdrawn"),
        withdrawRefusal:
          layer.accountId !== null
            ? "Only a Country’s or a Region’s Policy can withdraw a Type"
            : !above
              ? `${atStart(inText(nameAbove(undefined)))} doesn’t offer it: there’s nothing to withdraw`
              : undefined,
        notes: [
          ...[unitNote(type.id) ?? []].flat(),
          ...(unreached.length > 0
            ? [`Won’t reach the Workers of ${unreached.join(", ")}`]
            : []),
        ],
        steps:
          settings &&
          settings !== "withdrawn" &&
          settings.counting.per === "leaveYear"
            ? {
                part: stepsPart(type.id),
                text: stepsText(
                  settings.counting.steps,
                  settings.counting.unit ?? "days",
                ),
              }
            : undefined,
      };
    }),
  ];

  /**
   * The real form of `part`, in the page. `onDone` runs once what's typed has
   * been checked and taken, and `onCancel` when it's left as it was.
   */
  const form = (
    part: string,
    {
      onDone,
      onCancel,
      buttons = "own",
    }: {
      onDone: () => void;
      onCancel: () => void;
      /** Whose buttons send it: its own, or the page's. */
      buttons?: "own" | "page";
    },
  ): ReactNode => {
    const type = types.find(({ id }) => id === part || stepsPart(id) === part);
    // The form closes itself once it's done too, which isn't a Cancel.
    let done = false;
    const after = () => {
      done = true;
      onDone();
    };
    const common = {
      policy,
      open: true,
      onOpenChange: (open: boolean) => {
        if (!open && !done) onCancel();
      },
    };
    const ofType = type && {
      ...common,
      type,
      entry: setup.entries[type.id],
      above: resolveType(parentStack, type.id),
      check: {
        action,
        done: (settings: Parameters<typeof setEntry>[1]) => {
          setEntry(type.id, settings);
          after();
        },
      },
    };
    return (
      <InlineFormsContext key={part} value={buttons}>
        {part === "leaveYear" ? (
          <LeaveYearDialog
            {...common}
            above={leaveYearAbove}
            types={previewedTypesIn(stack, types)}
            today={page.today}
            check={{
              action,
              done: (leaveYear) => {
                set({ leaveYear });
                after();
              },
            }}
          />
        ) : part === "holidays" ? (
          <HolidaysDialog
            {...common}
            above={holidaysAbove}
            types={types.filter(({ id }) => countsPerLeaveYearIn(stack, id))}
            typeName={typeName}
            check={{
              action,
              done: (holidays) => {
                set({ holidays });
                after();
              },
            }}
          />
        ) : part === "timesheet" ? (
          <TimesheetDialog
            {...common}
            above={timesheetAbove}
            today={page.today}
            check={{
              action,
              done: (timesheet) => {
                set({ timesheet });
                after();
              },
            }}
          />
        ) : ofType && part === ofType.type.id ? (
          <TypeSettingsDialog
            {...ofType}
            typeName={typeName}
            types={types}
            leaveYear={resolveLeaveYear(stack).leaveYear}
            yearsScaleUp={scalesUpIn(stack, types)}
            replaces={replaces.includes(ofType.type.id)}
          />
        ) : ofType ? (
          <StepsDialog {...ofType} />
        ) : null}
      </InlineFormsContext>
    );
  };

  const sources = others.filter((other) => other.country !== null);
  const notReached = notReachedBy(listed, policy, Object.keys(setup.entries));

  return {
    state,
    ready: {
      title,
      parentName,
      settings,
      changes: settings.filter(({ changed }) => changed !== undefined).length,
      sources,
      state,
      form,
      waitingPeriodNotes: waitingPeriodNotesIn(stack, types),
      /** Whether adding it has to wait, while what it does is worked out. */
      working: moving.counting || switching.working,
      start: (
        <StartStep
          parentName={parentName}
          title={title}
          template={fresh?.template}
          noTemplate={fresh?.noTemplate}
          adopting={template !== undefined}
          onTemplate={state.startFromTemplate}
          sources={sources}
          sourceId={state.sourceId}
          source={state.source}
          sourceLayer={state.sourceLayer}
          setup={setup}
          onSource={state.copyFrom}
          onNothing={state.startFromNothing}
        />
      ),
      review: (
        <div className="flex flex-col gap-3">
          <ReviewStep
            title={title}
            setup={setup}
            reaches={fresh?.reaches}
            inherited={{
              leaveYear: leaveYearAbove.leaveYear,
              holidays: holidaysAbove.holidays,
              timesheet: timesheetAbove.timesheet,
            }}
            moving={moving}
            switching={switching}
            types={types}
            parentStack={parentStack}
            typeName={typeName}
            parentName={parentName}
            unitNote={unitNote}
            refusal={state.refusal}
            there={listed.some(isAtLayer(policy))}
            notReached={notReached}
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
        </div>
      ),
    },
  };
}
