import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { submissionOf } from "@poc/ui/react-router";
import { Alert, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Label } from "@poc/ui/components/label";
import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link, useFetcher, useLocation, useSearchParams } from "react-router";

import type { ListedPolicy, Policy } from "../data/policies-data";
import { type PolicyFormResult, refusalOf } from "../lib/policy-forms";
import { durationText } from "../lib/timesheet";
import {
  countsPerLeaveYearIn,
  floatingHolidaysTrouble,
  resolveHolidays,
  resolveLeaveYear,
  resolveFullTimeWeek,
  resolveStandardDay,
  resolveTimesheet,
  resolveType,
  scalesUpIn,
  type Resolved,
} from "../lib/effective-policy";
import { casesIn, listsCases } from "../lib/cases";
import { policiesSearchFor, policiesSearchOf } from "../lib/policies-search";
import { blocksText, deadlineAndBlocksText } from "../lib/deadlines";
import { floatingHolidaysWarning } from "../lib/floating-holidays";
import {
  allowanceText,
  approvalText,
  backdatingText,
  byCounting,
  carryOverText,
  countsInHours,
  entrySummary,
  families,
  familyNames,
  fullTimeWeekText,
  holidaysText,
  type OccasionAmount,
  perYearOf,
  policyHref,
  proRateText,
  protectedDaysText,
  type Protector,
  protectorText,
  timesheetText,
  type Type,
  waitingPeriodLengthText,
  countsDaysText,
  dayCountSetBy,
  unitOf,
  firstYearByMonthText,
  givesFirstYearByMonth,
  givesWholeFirstYear,
  givesWholeLastYearFrom,
  canBeTakenText,
  isScaledUp,
  isTakenNextYear,
  scaledUpText,
  wholeFirstYearText,
  wholeLastYearText,
  windowText,
} from "../lib/policies";
import { leaveYearText } from "../lib/leave-year-setting";
import { accountsSetting } from "../lib/hidden-types";
import { previewedTypesIn } from "../lib/leave-year-preview";
import { rollingDifferences } from "../lib/rolling-periods";
import {
  isNotice,
  isRequirement,
  ruleText,
  type SchedulingRule,
} from "../lib/scheduling";
import { countsEveryDay } from "../lib/unit-facts";
import { waitingPeriodNotesIn } from "../lib/waiting-period-note";
import { CasesRow } from "./cases-row";
import { CasesDialog } from "./policy-dialogs/cases-dialog";
import { FullTimeWeekDialog } from "./policy-dialogs/full-time-week-dialog";
import { HolidaysDialog } from "./policy-dialogs/holidays-dialog";
import { LeaveYearDialog } from "./policy-dialogs/leave-year-dialog";
import { NotReachedContext } from "./policy-dialogs/not-reached-context";
import { ProtectedDaysDialog } from "./policy-dialogs/protected-days-dialog";
import { SchedulingRulesDialog } from "./policy-dialogs/scheduling-rules-dialog";
import { StandardDayDialog } from "./policy-dialogs/standard-day-dialog";
import { TimesheetDialog } from "./policy-dialogs/timesheet-dialog";
import { TypeNameDialog } from "./policy-dialogs/type-name-dialog";
import { StepsDialog } from "./policy-dialogs/steps-dialog";
import { TypeSettingsDialog } from "./policy-dialogs/type-settings-dialog";
import { WaitingPeriodNotes } from "./policy-dialogs/waiting-period-notes";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";
import { StepsRow } from "./steps-row";

const upperFirst = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const archivedParam = "archived";

export type GridLayer = Policy & { name: string };

function EntryCell({
  resolved,
  setHere,
  withdrawn,
  changes,
  stopsWholeLastYear,
}: {
  resolved: Resolved | undefined;
  setHere: boolean;
  withdrawn: boolean;
  changes: readonly string[];
  stopsWholeLastYear: boolean;
}) {
  if (resolved === undefined) {
    if (withdrawn) {
      return <span className="font-medium line-through">Withdrawn</span>;
    }
    return <span aria-hidden>–</span>;
  }
  return (
    <span className={cn("block", !setHere && "text-muted-foreground/70")}>
      <span className={cn("block", setHere && "font-medium text-foreground")}>
        {allowanceText(resolved.settings)}
      </span>
      {byCounting<ReactNode>(resolved.settings.counting, {
        none: () => (
          <>
            <ApprovalLine resolved={resolved} setHere={setHere} />
            <DaysCountedLine resolved={resolved} setHere={setHere} />
          </>
        ),
        leaveYear: ({
          dayCount,
          carryOver,
          unit = "days",
          proRate,
          scalesUp,
          accrual,
          canBeTaken,
          waitingPeriod,
          wholeFirstYear,
          firstYearByMonth,
          wholeLastYearFrom,
        }) => {
          const leaversFrom =
            givesWholeLastYearFrom({ wholeLastYearFrom, accrual }) ??
            (stopsWholeLastYear ? "off" : undefined);
          const byMonth = givesFirstYearByMonth({
            firstYearByMonth,
            wholeFirstYear,
            accrual,
          });
          return (
            <>
              <ApprovalLine resolved={resolved} setHere={setHere} />
              <span
                className={cn(
                  "block text-xs",
                  setHere && "text-muted-foreground",
                )}
              >
                {[
                  ...(unit === "calendarDays"
                    ? [upperFirst(countsDaysText({ unit, dayCount })!)]
                    : []),
                  ...(countsEveryDay(unit) ? [] : [proRateText(proRate)]),
                  ...(isScaledUp({ scalesUp, proRate, unit })
                    ? [scaledUpText(true)]
                    : []),
                  ...(accrual === "monthly" ? ["Earned monthly"] : []),
                  ...(isTakenNextYear({ accrual, canBeTaken })
                    ? [canBeTakenText("nextYear")]
                    : []),
                  ...(waitingPeriod && waitingPeriod !== "none"
                    ? [
                        `Waiting period of ${waitingPeriodLengthText(waitingPeriod)}`,
                      ]
                    : []),
                  ...(givesWholeFirstYear({ wholeFirstYear, accrual })
                    ? [wholeFirstYearText(true)]
                    : []),
                  ...(byMonth ? [firstYearByMonthText(byMonth, unit)] : []),
                  ...(leaversFrom ? [wholeLastYearText(leaversFrom)] : []),
                ].join(" · ")}
              </span>
              <span
                className={cn(
                  "block text-xs",
                  setHere && "text-muted-foreground",
                )}
              >
                {carryOverText(carryOver, " · ", unit)}
              </span>
            </>
          );
        },
        rolling: ({ unit, proRate }) => (
          <>
            <ApprovalLine resolved={resolved} setHere={setHere} />
            {countsEveryDay(unit) ? (
              <DaysCountedLine resolved={resolved} setHere={setHere} />
            ) : (
              <ProRateLine proRate={proRate} setHere={setHere} />
            )}
            {changes.map((change) => (
              <span key={change} className="block text-xs text-warning-text">
                {change}
              </span>
            ))}
          </>
        ),
        occasion: ({ proRate, dayCount, gives }) => (
          <>
            {/* With a list, each Case's are in the row below. */}
            {!listsCases(gives) && (
              <DeadlineLine gives={gives} setHere={setHere} />
            )}
            <ApprovalLine resolved={resolved} setHere={setHere} />
            <ProRateLine proRate={proRate} setHere={setHere} />
            {dayCount && (
              <DaysCountedLine resolved={resolved} setHere={setHere} />
            )}
          </>
        ),
        // Approval and backdating are fixed for it, so go unsaid.
        arrival: (setting) => (
          <>
            <span
              className={cn(
                "block text-xs",
                setHere && "text-muted-foreground",
              )}
            >
              {windowText(setting.window)} · {blocksText(setting)}
            </span>
            <DaysCountedLine resolved={resolved} setHere={setHere} />
          </>
        ),
      })}
    </span>
  );
}

/** A cell's line of an Occasion's Deadline and most Blocks, where it has any. */
function DeadlineLine({
  gives,
  setHere,
}: {
  gives: OccasionAmount;
  setHere: boolean;
}) {
  const text = deadlineAndBlocksText(gives).join(" · ");
  if (text === "") return null;
  return (
    <span className={cn("block text-xs", setHere && "text-muted-foreground")}>
      {upperFirst(text)}
    </span>
  );
}

/** A cell's line: whether its Type needs approval, and its backdating. */
function ApprovalLine({
  resolved,
  setHere,
}: {
  resolved: Resolved;
  setHere: boolean;
}) {
  return (
    <span className={cn("block text-xs", setHere && "text-muted-foreground")}>
      {approvalText(resolved.settings)} ·{" "}
      {backdatingText(resolved.settings).toLowerCase()}
    </span>
  );
}

/** A cell's line of whether its Type is pro-rated by Working pattern. */
const ProRateLine = ({
  proRate,
  setHere,
}: {
  proRate: boolean;
  setHere: boolean;
}) => (
  <span className={cn("block text-xs", setHere && "text-muted-foreground")}>
    {proRateText(proRate)}
  </span>
);

/** Which days a Type in calendar days counts, nothing in any other unit. */
function DaysCountedLine({
  resolved: { settings },
  setHere,
}: {
  resolved: Resolved;
  setHere: boolean;
}) {
  const counted = countsDaysText({
    unit: unitOf(settings),
    dayCount: dayCountSetBy(settings),
  });
  return (
    counted && (
      <span className={cn("block text-xs", setHere && "text-muted-foreground")}>
        {upperFirst(counted)}
      </span>
    )
  );
}

/**
 * What the last of `stack` changes of what the layers above it come to for
 * the Type with `typeId`, a phrase each, where both count it per Rolling
 * period: nothing where it sets nothing, or either counts it otherwise.
 */
function rollingChangesIn(stack: readonly GridLayer[], typeId: string) {
  if (stack.at(-1)?.entries[typeId] === undefined) return [];
  const own = resolveType(stack, typeId)?.settings.counting;
  const above = resolveType(stack.slice(0, -1), typeId)?.settings.counting;
  return own?.per === "rolling" && above?.per === "rolling"
    ? rollingDifferences(own, above)
    : [];
}

/**
 * Whether the last of `stack` turns off the whole last Leave year for the Type
 * with `typeId`, which it would otherwise take from the layers above it.
 */
function stopsWholeLastYearIn(stack: readonly GridLayer[], typeId: string) {
  const layer = stack.at(-1);
  const entry = layer?.entries[typeId];
  if (
    layer === undefined ||
    entry === undefined ||
    entry === "withdrawn" ||
    entry.counting.per !== "leaveYear" ||
    entry.counting.wholeLastYearFrom !== "off"
  ) {
    return false;
  }
  const leftAbove = {
    ...entry,
    counting: { ...entry.counting, wholeLastYearFrom: null },
  };
  const counting = resolveType(
    [
      ...stack.slice(0, -1),
      { ...layer, entries: { ...layer.entries, [typeId]: leftAbove } },
    ],
    typeId,
  )?.settings.counting;
  return (
    counting?.per === "leaveYear" &&
    givesWholeLastYearFrom(counting) !== undefined
  );
}

/**
 * What a cell says to a screen reader: what its Type comes to, what that
 * `changes` of the layer above, and the Policy it comes from when that
 * isn't the cell's own.
 */
function entryLabel(
  layer: GridLayer,
  resolved: Resolved<GridLayer> | undefined,
  withdrawn: boolean,
  changes: readonly string[],
  typeName: (typeId: string) => string | undefined,
) {
  if (resolved === undefined) return withdrawn ? "Withdrawn" : "Not offered";
  const summary = [entrySummary(resolved.settings, typeName), ...changes].join(
    "; ",
  );
  return resolved.from.id === layer.id
    ? summary
    : `${summary}, from ${resolved.from.name}`;
}

/**
 * An icon-only button, `label` its name and its tooltip: grey at rest,
 * darkening on hover, with no background, as Account's Holidays' are.
 */
function IconAction({
  label,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground hover:bg-transparent hover:text-foreground dark:hover:bg-transparent"
          aria-label={label}
          {...props}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * A Type's row heading: its name, then Rename, and Archive or Restore, as
 * icons named by their tooltips, shown while the heading is hovered or
 * focused. The icons lie over the end of a
 * long name, so that hidden they take no room and leave the row no taller.
 */
function TypeHeading({ type, onRename }: { type: Type; onRename: () => void }) {
  return (
    <PlainHead
      scope="row"
      className="group sticky left-0 z-10 border-b bg-background py-2 pr-3"
    >
      <span className="relative flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={cn(type.archived && "text-muted-foreground")}>
          {type.name}
        </span>
        {type.archived && <ArchivedBadge />}
        <TooltipProvider>
          <span className="absolute -top-0.5 right-0 flex gap-0.5 bg-background opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
            <IconAction
              type="button"
              label={`Rename ${type.name}`}
              onClick={onRename}
            >
              <PencilIcon className="size-4" />
            </IconAction>
            {type.archived ? (
              <RestoreType type={type} />
            ) : (
              <ArchiveType type={type} />
            )}
          </span>
        </TooltipProvider>
      </span>
    </PlainHead>
  );
}

const typeFields = (intent: string, { id, name }: Type) => (
  <>
    <input type="hidden" name="intent" value={intent} />
    <input type="hidden" name="typeId" value={id} />
    <input type="hidden" name="name" value={name} />
  </>
);

/** Asks first, as it's the same Type in every Policy, and says why it's refused. */
function ArchiveType({ type }: { type: Type }) {
  const fetcher = useFetcher<PolicyFormResult>();
  const { running, error } = submissionOf(fetcher);
  return (
    <ConfirmDialog
      trigger={
        <IconAction type="button" label={`Archive ${type.name}`}>
          <ArchiveBoxIcon className="size-4" />
        </IconAction>
      }
      verb="Archive"
      record={type.name}
      text={
        <p>
          Nobody can request or record it any more, whichever Policy they’re
          under. To restore it, tick Show Archived Types.
        </p>
      }
      running={running}
      error={error ?? refusalOf(fetcher.data)}
      renderForm={({ children, ...props }) => (
        <fetcher.Form method="post" {...props}>
          {typeFields("archive-type", type)}
          {children}
        </fetcher.Form>
      )}
    />
  );
}

function RestoreType({ type }: { type: Type }) {
  const fetcher = useFetcher<PolicyFormResult>();
  return (
    <fetcher.Form method="post">
      {typeFields("restore-type", type)}
      <IconAction
        type="submit"
        disabled={fetcher.state !== "idle"}
        label={`Restore ${type.name}`}
      >
        <ArrowUturnLeftIcon className="size-4" />
      </IconAction>
    </fetcher.Form>
  );
}

/**
 * What a Protected days cell shows: a line for each Type that protects
 * its Type's days once its layer has had its say, or "None", bold where
 * the layer sets the Type and faint where it comes from the left; a dash
 * where the Type doesn't count per Leave year there.
 */
function ProtectedDaysCell({
  protectedBy,
  setHere,
  typeName,
}: {
  protectedBy: readonly Protector[] | undefined;
  setHere: boolean;
  typeName: (typeId: string) => string | undefined;
}) {
  if (protectedBy === undefined) return <span aria-hidden>–</span>;
  return (
    <span
      className={cn(
        "block text-xs",
        setHere ? "font-medium text-foreground" : "text-muted-foreground/70",
      )}
    >
      {protectedBy.length === 0
        ? "None"
        : protectedBy.map((protector) => (
            <span key={protector.typeId} className="block">
              {protectorText(protector, typeName)}
            </span>
          ))}
    </span>
  );
}

/** What protects a resolved Type's days: none where it can't have any. */
const protectedByIn = (resolved: Resolved | undefined) =>
  resolved && perYearOf(resolved.settings)?.carryOver.protectedBy;

/** Which of the grid's dialogs is open, and for which Type. */
type Open =
  | {
      dialog:
        | "settings"
        | "rename"
        | "steps"
        | "protected-days"
        | "scheduling-rules"
        | "cases";
      type: Type;
    }
  | {
      dialog:
        | "add"
        | "leave-year"
        | "standard-day"
        | "full-time-week"
        | "holidays"
        | "timesheet";
    }
  | undefined;

/**
 * The Protected days row under a Type that counts per Leave year in the
 * Policy's own stack, indented: a cell for each layer, only the Policy's
 * own opening the dialog that sets them, while the Type isn't Archived.
 */
function ProtectedDaysRow({
  type,
  stack,
  typeName,
  onOpen,
}: {
  type: Type;
  stack: GridLayer[];
  typeName: (typeId: string) => string | undefined;
  onOpen: () => void;
}) {
  const policy = stack.at(-1)!;
  const cell = "block w-full rounded px-2 py-1.5 text-left";
  return (
    <PlainRow>
      <PlainHead
        scope="row"
        className="sticky left-0 z-10 border-b bg-background py-2 pr-3 pl-4 font-normal"
      >
        Protected days
      </PlainHead>
      {stack.map((layer, index) => {
        const protectedBy = protectedByIn(
          resolveType(stack.slice(0, index + 1), type.id),
        );
        const content = (
          <ProtectedDaysCell
            protectedBy={protectedBy}
            setHere={layer.entries[type.id] !== undefined}
            typeName={typeName}
          />
        );
        const own = layer.id === policy.id;
        return (
          <PlainCell
            key={layer.id}
            className={cn("border-b border-l p-0.5", own && "bg-primary/5")}
          >
            {own && !type.archived && protectedBy ? (
              <button
                type="button"
                className={cn(cell, "hover:bg-muted")}
                aria-label={`${type.name}’s Protected days: ${protectedDaysText(protectedBy, typeName)}`}
                onClick={onOpen}
              >
                {content}
              </button>
            ) : (
              <span className={cell}>{content}</span>
            )}
          </PlainCell>
        );
      })}
    </PlainRow>
  );
}

/** A resolved Type's Scheduling rules: nothing where it isn't counted per Leave year. */
const schedulingRulesIn = (
  resolved: Resolved | undefined,
): readonly SchedulingRule[] | undefined => {
  const counting = resolved && perYearOf(resolved.settings);
  return counting && (counting.schedulingRules ?? []);
};

/** A rule's key among a Type's Scheduling rules: there's one of each. */
const ruleKey = (rule: SchedulingRule) =>
  isRequirement(rule)
    ? rule.id
    : isNotice(rule) && rule.tiedTo !== undefined
      ? `notice ${rule.tiedTo}`
      : rule.kind;

/** A Type's Scheduling rules in a line: their card sentences, or "None". */
const schedulingRulesText = (
  rules: readonly SchedulingRule[],
  inCalendarDays: boolean,
) =>
  rules.length === 0
    ? "None"
    : rules.map((rule) => ruleText(rule, rules, inCalendarDays)).join("; ");

/**
 * The Scheduling rules row under a Type's Protected days in the Policy's
 * own stack, indented, drawn as that row is: a line for each rule in the
 * card's words, or "None", bold where the layer sets the Type and faint
 * where it comes from the left, a dash where the Type doesn't count per
 * Leave year; only the Policy's own cell opening the dialog that sets
 * them, while the Type isn't Archived.
 */
function SchedulingRulesRow({
  type,
  stack,
  onOpen,
}: {
  type: Type;
  stack: GridLayer[];
  onOpen: () => void;
}) {
  const policy = stack.at(-1)!;
  const cell = "block w-full rounded px-2 py-1.5 text-left";
  return (
    <PlainRow>
      <PlainHead
        scope="row"
        className="sticky left-0 z-10 border-b bg-background py-2 pr-3 pl-4 font-normal"
      >
        Scheduling rules
      </PlainHead>
      {stack.map((layer, index) => {
        const resolved = resolveType(stack.slice(0, index + 1), type.id);
        const rules = schedulingRulesIn(resolved);
        const inCalendarDays =
          resolved !== undefined &&
          unitOf(resolved.settings) === "calendarDays";
        const setHere = layer.entries[type.id] !== undefined;
        const content =
          rules === undefined ? (
            <span aria-hidden>–</span>
          ) : (
            <span
              className={cn(
                "block text-xs",
                setHere
                  ? "font-medium text-foreground"
                  : "text-muted-foreground/70",
              )}
            >
              {rules.length === 0
                ? "None"
                : rules.map((rule) => (
                    <span key={ruleKey(rule)} className="block">
                      {ruleText(rule, rules, inCalendarDays)}
                    </span>
                  ))}
            </span>
          );
        const own = layer.id === policy.id;
        return (
          <PlainCell
            key={layer.id}
            className={cn("border-b border-l p-0.5", own && "bg-primary/5")}
          >
            {own && !type.archived && rules !== undefined ? (
              <button
                type="button"
                className={cn(cell, "hover:bg-muted")}
                aria-label={`${type.name}’s Scheduling rules: ${schedulingRulesText(rules, inCalendarDays)}`}
                onClick={onOpen}
              >
                {content}
              </button>
            ) : (
              <span className={cell}>{content}</span>
            )}
          </PlainCell>
        );
      })}
    </PlainRow>
  );
}

/**
 * A Policy's grid of its own stack, from the Default down to itself: a
 * column per layer, its rows the Leave year's start, its Standard day, its
 * Holidays, its Timesheet, and then the Types by Family. Each cell is what the row comes to once that layer has had its
 * say. Only the Policy's own column, the last, is edited, a cell opening
 * the dialog that sets it; another column's heading opens that Policy.
 * Archived Types show only with "Show Archived Types", which the address
 * keeps. Under it, Add a Type. Narrow, it scrolls sideways, the Type column
 * pinned, and opens on the Policy's own. A note under it says where a Type's Waiting period doesn't match
 * the Leave year (`waitingPeriodNotesIn`).
 */
export function PolicyGrid({
  stack,
  types,
  today,
  notReached = [],
  replaces = [],
}: {
  /** The Policy's stack, the Default first and the Policy itself last. */
  stack: GridLayer[];
  types: Type[];
  /** Today, which a Required Timesheet's date starts from. */
  today: string;
  /** For a Region Policy, the Account Policies whose Workers it doesn't reach for the Types they set. */
  notReached?: ListedPolicy[];
  /** For an Account's for a whole Country, the Types its Regions' Policies set, by id. */
  replaces?: string[];
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const showArchived = searchParams.get(archivedParam) === "true";
  const showsArchived = useId();
  // The list's, which another layer's page keeps.
  const kept = policiesSearchFor(policiesSearchOf(useLocation().search));
  const [open, setOpen] = useState<Open>();
  const closing = (isOpen: boolean) => {
    if (!isOpen) setOpen(undefined);
  };
  const shown = types.filter((type) => showArchived || !type.archived);
  const policy = stack.at(-1)!;
  const above = stack.slice(0, -1);
  const isDefault = policy.country === null;
  const own = (layer: GridLayer) => layer.id === policy.id;
  const column = (layer: GridLayer) => (own(layer) ? "bg-primary/5" : "");
  const cell = "block w-full rounded px-2 py-1.5 text-left";
  const leaveYearAbove = above.length > 0 ? resolveLeaveYear(above) : undefined;
  const typeName = (id: string) => types.find((type) => type.id === id)?.name;
  const trouble = floatingHolidaysTrouble(stack);
  const { holidays: resolvedHolidays } = resolveHolidays(stack);
  // Opens on its own column, the last, where they don't all fit.
  const grid = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const scroller = grid.current?.parentElement;
    if (scroller) scroller.scrollLeft = scroller.scrollWidth;
  }, [policy.id]);

  return (
    <div className="flex flex-col gap-4">
      {/* `isolate` keeps the pinned column under the Shell’s sticky header. */}
      <div className="@container isolate">
        <Table
          ref={grid}
          aria-label={`${policy.name} Policy`}
          className="max-w-4xl border-separate border-spacing-0"
        >
          <TableHeader>
            <PlainRow>
              <PlainHead
                scope="col"
                className="sticky left-0 z-10 w-32 min-w-32 bg-background sm:w-56 sm:min-w-44"
              >
                <span className="sr-only">Setting</span>
              </PlainHead>
              {stack.map((layer) => (
                <PlainHead
                  key={layer.id}
                  scope="col"
                  // No wider on a phone than the room beside the pinned
                  // column, which would cover the rest.
                  className={cn(
                    "min-w-[min(12rem,100cqw-8rem)] border-b border-l px-3 py-2 align-bottom",
                    column(layer),
                  )}
                >
                  {own(layer) ? (
                    <>
                      {layer.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        This Policy: click a cell to change it
                      </span>
                    </>
                  ) : (
                    <Link
                      to={policyHref(layer) + kept}
                      className="block hover:underline"
                    >
                      {layer.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        Open to change
                      </span>
                    </Link>
                  )}
                </PlainHead>
              ))}
            </PlainRow>
          </TableHeader>
          <TableBody>
            <PlainRow>
              <PlainHead
                scope="row"
                className="sticky left-0 z-10 border-b bg-background py-2 pr-3 font-medium"
              >
                Leave year starts
              </PlainHead>
              {stack.map((layer, index) => {
                const resolved = resolveLeaveYear(stack.slice(0, index + 1));
                const text = leaveYearText(resolved.leaveYear);
                const style = cn(
                  cell,
                  layer.leaveYear ? "font-medium" : "text-muted-foreground/70",
                );
                return (
                  <PlainCell
                    key={layer.id}
                    className={cn("border-b border-l p-0.5", column(layer))}
                  >
                    {own(layer) ? (
                      <button
                        type="button"
                        className={cn(style, "hover:bg-muted")}
                        aria-label={`Leave year starts: ${text}${
                          layer.leaveYear ? "" : `, from ${resolved.from.name}`
                        }`}
                        onClick={() => setOpen({ dialog: "leave-year" })}
                      >
                        {text}
                      </button>
                    ) : (
                      <span className={style}>{text}</span>
                    )}
                  </PlainCell>
                );
              })}
            </PlainRow>
            <PlainRow>
              <PlainHead
                scope="row"
                className="sticky left-0 z-10 border-b bg-background py-2 pr-3 font-medium"
              >
                Standard day
              </PlainHead>
              {stack.map((layer, index) => {
                const resolved = resolveStandardDay(stack.slice(0, index + 1));
                const text = durationText(resolved.minutes);
                const style = cn(
                  cell,
                  layer.standardDay
                    ? "font-medium"
                    : "text-muted-foreground/70",
                );
                const content = (
                  <>
                    {text}
                    <span className="block text-xs font-normal text-muted-foreground">
                      Without a Working pattern
                    </span>
                  </>
                );
                return (
                  <PlainCell
                    key={layer.id}
                    className={cn("border-b border-l p-0.5", column(layer))}
                  >
                    {own(layer) ? (
                      <button
                        type="button"
                        className={cn(style, "hover:bg-muted")}
                        aria-label={`Standard day: ${text}${
                          layer.standardDay || !resolved.from
                            ? ""
                            : `, from ${resolved.from.name}`
                        }`}
                        onClick={() => setOpen({ dialog: "standard-day" })}
                      >
                        {content}
                      </button>
                    ) : (
                      <span className={style}>{content}</span>
                    )}
                  </PlainCell>
                );
              })}
            </PlainRow>
            <PlainRow>
              <PlainHead
                scope="row"
                className="sticky left-0 z-10 border-b bg-background py-2 pr-3 font-medium"
              >
                Full-time week
              </PlainHead>
              {stack.map((layer, index) => {
                const upTo = stack.slice(0, index + 1);
                const resolved = resolveFullTimeWeek(upTo);
                const text = fullTimeWeekText(
                  resolved.fullTimeWeek,
                  resolveStandardDay(upTo).minutes,
                );
                const style = cn(
                  cell,
                  layer.fullTimeWeek
                    ? "font-medium"
                    : "text-muted-foreground/70",
                );
                const inherited = layer.fullTimeWeek
                  ? undefined
                  : resolved.from?.name;
                return (
                  <PlainCell
                    key={layer.id}
                    className={cn("border-b border-l p-0.5", column(layer))}
                  >
                    {own(layer) ? (
                      <button
                        type="button"
                        className={cn(style, "hover:bg-muted")}
                        aria-label={`Full-time week: ${text}${
                          inherited ? `, from ${inherited}` : ""
                        }`}
                        onClick={() => setOpen({ dialog: "full-time-week" })}
                      >
                        {text}
                      </button>
                    ) : (
                      <span className={style}>{text}</span>
                    )}
                  </PlainCell>
                );
              })}
            </PlainRow>
            <PlainRow>
              <PlainHead
                scope="row"
                className="sticky left-0 z-10 border-b bg-background py-2 pr-3 font-medium"
              >
                Holidays
              </PlainHead>
              {stack.map((layer, index) => {
                const resolved = resolveHolidays(stack.slice(0, index + 1));
                const text = holidaysText(resolved.holidays, typeName);
                const label = `Holidays: ${text}${
                  layer.holidays
                    ? ""
                    : resolved.from
                      ? `, from ${resolved.from.name}`
                      : ", as no Policy sets them"
                }`;
                const style = cn(
                  cell,
                  layer.holidays ? "font-medium" : "text-muted-foreground/70",
                );
                return (
                  <PlainCell
                    key={layer.id}
                    className={cn("border-b border-l p-0.5", column(layer))}
                  >
                    {own(layer) ? (
                      <button
                        type="button"
                        className={cn(style, "hover:bg-muted")}
                        aria-label={label}
                        onClick={() => setOpen({ dialog: "holidays" })}
                      >
                        {text}
                      </button>
                    ) : (
                      <span className={style} aria-label={label}>
                        {text}
                      </span>
                    )}
                  </PlainCell>
                );
              })}
            </PlainRow>
            <PlainRow>
              <PlainHead
                scope="row"
                className="sticky left-0 z-10 border-b bg-background py-2 pr-3 font-medium"
              >
                Timesheet
              </PlainHead>
              {stack.map((layer, index) => {
                const resolved = resolveTimesheet(stack.slice(0, index + 1));
                const text = timesheetText(resolved.timesheet);
                // An Account Policy lower than its Country is lifted to it.
                const sets = resolved.from?.id === layer.id;
                const label = `Timesheet: ${text}${
                  sets
                    ? ""
                    : resolved.from
                      ? `, from ${resolved.from.name}`
                      : ", as no Policy sets it"
                }`;
                const style = cn(
                  cell,
                  sets ? "font-medium" : "text-muted-foreground/70",
                );
                return (
                  <PlainCell
                    key={layer.id}
                    className={cn("border-b border-l p-0.5", column(layer))}
                  >
                    {own(layer) ? (
                      <button
                        type="button"
                        className={cn(style, "hover:bg-muted")}
                        aria-label={label}
                        onClick={() => setOpen({ dialog: "timesheet" })}
                      >
                        {text}
                      </button>
                    ) : (
                      <span className={style} aria-label={label}>
                        {text}
                      </span>
                    )}
                  </PlainCell>
                );
              })}
            </PlainRow>
            {families.flatMap((family) => [
              <PlainRow key={family}>
                <PlainHead
                  colSpan={stack.length + 1}
                  scope="rowgroup"
                  className="pt-4 pb-1 text-xs font-medium text-muted-foreground"
                >
                  <span className="sticky left-0">{familyNames[family]}</span>
                </PlainHead>
              </PlainRow>,
              ...shown
                .filter((type) => type.family === family)
                .flatMap((type) => [
                  <PlainRow key={type.id}>
                    <TypeHeading
                      type={type}
                      onRename={() => setOpen({ dialog: "rename", type })}
                    />
                    {stack.map((layer, index) => {
                      const entry = layer.entries[type.id];
                      const resolved = resolveType(
                        stack.slice(0, index + 1),
                        type.id,
                      );
                      const changes = rollingChangesIn(
                        stack.slice(0, index + 1),
                        type.id,
                      );
                      const content = (
                        <EntryCell
                          changes={changes}
                          stopsWholeLastYear={stopsWholeLastYearIn(
                            stack.slice(0, index + 1),
                            type.id,
                          )}
                          resolved={resolved}
                          setHere={entry !== undefined}
                          withdrawn={entry === "withdrawn"}
                        />
                      );
                      const label = `${type.name}: ${entryLabel(
                        layer,
                        resolved,
                        entry === "withdrawn",
                        changes,
                        typeName,
                      )}`;
                      return (
                        <PlainCell
                          key={layer.id}
                          className={cn(
                            "border-b border-l p-0.5",
                            column(layer),
                          )}
                        >
                          {own(layer) && !type.archived ? (
                            <button
                              type="button"
                              className={cn(cell, "hover:bg-muted")}
                              aria-label={label}
                              onClick={() =>
                                setOpen({ dialog: "settings", type })
                              }
                            >
                              {content}
                            </button>
                          ) : (
                            <span className={cell} aria-label={label}>
                              {content}
                            </span>
                          )}
                        </PlainCell>
                      );
                    })}
                  </PlainRow>,
                  ...(protectedByIn(resolveType(stack, type.id))
                    ? [
                        <StepsRow
                          key={`${type.id}-steps`}
                          type={type}
                          stack={stack}
                          onOpen={() => setOpen({ dialog: "steps", type })}
                        />,
                        <ProtectedDaysRow
                          key={`${type.id}-protected`}
                          type={type}
                          stack={stack}
                          typeName={typeName}
                          onOpen={() =>
                            setOpen({ dialog: "protected-days", type })
                          }
                        />,
                      ]
                    : []),
                  ...(schedulingRulesIn(resolveType(stack, type.id))
                    ? [
                        <SchedulingRulesRow
                          key={`${type.id}-scheduling`}
                          type={type}
                          stack={stack}
                          onOpen={() =>
                            setOpen({ dialog: "scheduling-rules", type })
                          }
                        />,
                      ]
                    : []),
                  ...(casesIn(resolveType(stack, type.id)?.settings)
                    ? [
                        <CasesRow
                          key={`${type.id}-cases`}
                          type={type}
                          stack={stack}
                          onOpen={() => setOpen({ dialog: "cases", type })}
                        />,
                      ]
                    : []),
                ]),
            ])}
          </TableBody>
        </Table>
      </div>
      {trouble && resolvedHolidays.kind === "floating" && (
        <Alert tone="critical" className="max-w-4xl">
          <AlertDescription>
            {floatingHolidaysWarning(
              typeName(resolvedHolidays.typeId) ?? resolvedHolidays.typeId,
              trouble,
            )}
          </AlertDescription>
        </Alert>
      )}
      <WaitingPeriodNotes notes={waitingPeriodNotesIn(stack, types)} />
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen({ dialog: "add" })}
        >
          <PlusIcon aria-hidden className="size-4" />
          Add a Type
        </Button>
        <div className="flex items-center gap-2">
          <Checkbox
            id={showsArchived}
            checked={showArchived}
            onCheckedChange={(checked) =>
              setSearchParams(
                (params) => {
                  if (checked === true) params.set(archivedParam, "true");
                  else params.delete(archivedParam);
                  return params;
                },
                { replace: true, preventScrollReset: true },
              )
            }
          />
          <Label htmlFor={showsArchived} className="font-normal">
            Show Archived Types
          </Label>
        </div>
        <span className="text-xs text-muted-foreground">
          {isDefault ? (
            "“–” isn’t offered. A new Type is offered nowhere until a Policy sets it."
          ) : (
            <>
              <strong className="text-foreground">Bold</strong> is set in that
              Policy; faint comes from the left; “–” isn’t offered.
            </>
          )}
        </span>
      </div>

      <TypeNameDialog open={open?.dialog === "add"} onOpenChange={closing} />
      {open && "type" in open && (
        <>
          <TypeNameDialog
            type={open.type}
            open={open.dialog === "rename"}
            onOpenChange={closing}
          />
          <NotReachedContext
            value={accountsSetting(notReached, policy, open.type.id)}
          >
            <TypeSettingsDialog
              type={open.type}
              policy={policy}
              entry={policy.entries[open.type.id]}
              above={
                above.length > 0 ? resolveType(above, open.type.id) : undefined
              }
              typeName={typeName}
              types={types}
              leaveYear={resolveLeaveYear(stack).leaveYear}
              open={open.dialog === "settings"}
              onOpenChange={closing}
              standardDay={resolveStandardDay(stack).minutes}
              fullTimeWeek={resolveFullTimeWeek(stack).fullTimeWeek}
              yearsScaleUp={scalesUpIn(stack, types)}
              replaces={replaces.includes(open.type.id)}
            />
            <StepsDialog
              type={open.type}
              policy={policy}
              entry={policy.entries[open.type.id]}
              above={
                above.length > 0 ? resolveType(above, open.type.id) : undefined
              }
              open={open.dialog === "steps"}
              onOpenChange={closing}
            />
            <ProtectedDaysDialog
              type={open.type}
              policy={policy}
              entry={policy.entries[open.type.id]}
              above={
                above.length > 0 ? resolveType(above, open.type.id) : undefined
              }
              types={types}
              open={open.dialog === "protected-days"}
              onOpenChange={closing}
            />
            <SchedulingRulesDialog
              type={open.type}
              policy={policy}
              entry={policy.entries[open.type.id]}
              above={
                above.length > 0 ? resolveType(above, open.type.id) : undefined
              }
              leaveYear={resolveLeaveYear(stack).leaveYear}
              standardDay={resolveStandardDay(stack).minutes}
              fullTimeWeek={resolveFullTimeWeek(stack).fullTimeWeek}
              today={today}
              open={open.dialog === "scheduling-rules"}
              onOpenChange={closing}
            />
            <CasesDialog
              type={open.type}
              policy={policy}
              entry={policy.entries[open.type.id]}
              above={
                above.length > 0 ? resolveType(above, open.type.id) : undefined
              }
              open={open.dialog === "cases"}
              onOpenChange={closing}
            />
          </NotReachedContext>
        </>
      )}
      <HolidaysDialog
        policy={policy}
        above={above.length > 0 ? resolveHolidays(above) : undefined}
        types={types.filter(
          (type) => !type.archived && countsPerLeaveYearIn(stack, type.id),
        )}
        typeName={typeName}
        open={open?.dialog === "holidays"}
        onOpenChange={closing}
      />
      <TimesheetDialog
        policy={policy}
        above={above.length > 0 ? resolveTimesheet(above) : undefined}
        today={today}
        open={open?.dialog === "timesheet"}
        onOpenChange={closing}
      />
      <LeaveYearDialog
        policy={policy}
        above={leaveYearAbove}
        types={previewedTypesIn(stack, types)}
        today={today}
        open={open?.dialog === "leave-year"}
        onOpenChange={closing}
      />
      <FullTimeWeekDialog
        policy={policy}
        above={
          above.length > 0
            ? {
                ...resolveFullTimeWeek(above),
                standardDay: resolveStandardDay(above).minutes,
              }
            : undefined
        }
        open={open?.dialog === "full-time-week"}
        onOpenChange={closing}
      />
      <StandardDayDialog
        policy={policy}
        above={above.length > 0 ? resolveStandardDay(above) : undefined}
        typesInHours={types
          .filter((type) => {
            const resolved = resolveType(stack, type.id);
            return (
              !type.archived &&
              resolved !== undefined &&
              countsInHours(resolved.settings)
            );
          })
          .map(({ name }) => name)}
        open={open?.dialog === "standard-day"}
        onOpenChange={closing}
      />
    </div>
  );
}
