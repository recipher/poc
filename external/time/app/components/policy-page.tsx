import { ChevronLeftIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  ChangesTab,
  countryValue,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { Pager } from "@poc/ui/components/pager";
import { TabBar } from "@poc/ui/components/tab-bar";
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { Form, Link, useFetcher, useLocation } from "react-router";

import type { PolicyPageData } from "../data/policy-page.server";
import { noneYetText, potAmountText } from "../lib/balance-text";
import { sumText } from "../lib/entitlement-text";
import { casesOf, casesText } from "../lib/cases";
import { type Deadline, deadlineKinds } from "../lib/deadlines";
import { leaveYearsText } from "../lib/leave-year-names";
import {
  type Counting,
  doesNotCount,
  entrySummary,
  familyNames,
  fullTimeWeekText,
  holidaysText,
  isFamily,
  type OccasionAmount,
  occasionUnits,
  type Protector,
  type Tier,
  tiersFrom,
  timesheetText,
  unlimited,
  type WaitingPeriodSetting,
  type WaitingPeriodUnit,
  waitingPeriodUnits,
  type WaitingPeriodVariant,
  waitingPeriodVariants,
  type WindowCloseUnit,
  windowCloseUnits,
} from "../lib/policies";
import { leaveYearText, monthNames } from "../lib/leave-year-setting";
import { rollingLengthUnits, rollingRuns } from "../lib/rolling-setting";
import type { PolicyFormResult } from "../lib/policy-forms";
import type { SchedulingRule } from "../lib/scheduling";
import {
  defaultStepsCountFrom,
  type Steps,
  stepsCountFrom,
} from "../lib/steps";
import { allowanceInFullText } from "../lib/steps-text";
import { sectionPaths } from "../lib/sections";
import { durationText } from "../lib/timesheet";
import { PolicyGrid } from "./policy-grid";

/** Below `md`, a way back from a Policy to the list of them. */
export function BackToPolicies() {
  return (
    <Link
      to="/policies"
      className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:hidden"
    >
      <ChevronLeftIcon aria-hidden className="size-4" />
      All Policies
    </Link>
  );
}

/** A stored number, or `null`. */
const numberOrNull = (value: unknown) =>
  value === null ? null : Number(value);

/** Whether `value` is what a Window's close is counted in. */
const isWindowCloseUnit = (value: unknown): value is WindowCloseUnit =>
  (windowCloseUnits as readonly unknown[]).includes(value);

/**
 * The protecting Types a Policy Change holds of a Type: none in a Change
 * made before Protected days, or of a Type without them.
 */
function changedProtectorsOf(value: unknown): Protector[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((protector: unknown) => {
    const { typeId, expiryMonths } = (protector ?? {}) as Record<
      string,
      unknown
    >;
    return typeof typeId === "string"
      ? [
          {
            typeId,
            expiryMonths:
              typeof expiryMonths === "number" ? expiryMonths : null,
          },
        ]
      : [];
  });
}

/**
 * A Tier as a Policy Change holds it: its cap, a number or no limit, in
 * minutes where it's in hours (`capMinutes`), and expiry.
 */
const changedTierOf = ({
  cap: capDays = null,
  capMinutes = null,
  expiryMonths = null,
}: Record<string, unknown>): Tier => {
  const cap = capMinutes ?? capDays;
  return {
    cap: cap === null ? null : cap === unlimited ? unlimited : Number(cap),
    expiryMonths: expiryMonths === null ? null : Number(expiryMonths),
  };
};

/**
 * What a Policy Change holds of a Type, as the Changes view says it: its
 * settings, its protecting Types named by `typeNames`, "Withdrawn", or
 * "Not set here" once handed back.
 */
function typeChangeValue(value: unknown, typeNames: Record<string, string>) {
  if (value === null) return "Not set here";
  if (value === "withdrawn") return "Withdrawn";
  if (typeof value !== "object") return rawValue(value);
  const {
    approval,
    backdating,
    backdatingDays,
    counts,
    allowance,
    allowanceMinutes,
    steps,
    carryOverCap = null,
    carryOverCapMinutes = null,
    carryOverExpiryMonths = null,
    carryOverDeficit = false,
    carryOverSecondTier = null,
    arrivalUnit = null,
    arrivalAllowance = null,
    // No default: absent, it isn't in hours, where null is no limit.
    arrivalAllowanceMinutes,
    arrivalAllowanceForSeveral = null,
    arrivalAllowanceForSeveralMinutes = null,
    windowOpensWeeks = null,
    windowCloses = null,
    windowClosesUnit = null,
    mostBlocks = null,
    protectedBy,
    proRate,
    accrual,
    pausedBy,
    waitingPeriod,
    schedulingRules,
    occasion,
    rolling,
  } = value as Record<string, unknown>;
  if (
    typeof approval !== "boolean" ||
    typeof counts !== "boolean" ||
    !["none", "days", "unlimited"].includes(backdating as string)
  ) {
    return rawValue(value);
  }
  const perOccasion = changedOccasionOf(occasion);
  const cases = perOccasion && casesOf(perOccasion.gives);
  const summary = entrySummary(
    {
      approval,
      backdating:
        backdating === "days"
          ? Number(backdatingDays)
          : (backdating as "none" | "unlimited"),
      // Only a Change of a Type counted per Rolling period, per Occasion or
      // per Arrival has its settings.
      counting:
        perOccasion ??
        changedRollingOf(rolling) ??
        (arrivalUnit !== null
          ? {
              per: "arrival",
              // Only a Change of one in hours has the minutes, its unit
              // written as days.
              ...(arrivalAllowanceMinutes !== undefined
                ? {
                    unit: "hours" as const,
                    allowance: numberOrNull(arrivalAllowanceMinutes),
                    allowanceForSeveral: numberOrNull(
                      arrivalAllowanceForSeveralMinutes,
                    ),
                  }
                : {
                    unit: arrivalUnit === "days" ? "days" : "weeks",
                    allowance: numberOrNull(arrivalAllowance),
                    allowanceForSeveral: numberOrNull(
                      arrivalAllowanceForSeveral,
                    ),
                  }),
              window: {
                opensWeeksBefore: Number(windowOpensWeeks),
                closes: {
                  count: Number(windowCloses),
                  unit: isWindowCloseUnit(windowClosesUnit)
                    ? windowClosesUnit
                    : "years",
                },
              },
              mostBlocks: numberOrNull(mostBlocks),
            }
          : counts
            ? {
                per: "leaveYear",
                ...(typeof allowanceMinutes === "number"
                  ? { unit: "hours" as const, allowance: allowanceMinutes }
                  : { allowance: Number(allowance) }),
                ...(changedStepsOf(steps) && { steps: changedStepsOf(steps) }),
                // A Change made before carry-over has none of the rule's fields:
                // the Type carried nothing and wrote a deficit off.
                carryOver: {
                  // Only a Change of a rule with two Tiers has the second:
                  // one from before reads as one Tier.
                  tiers: tiersFrom(
                    changedTierOf({
                      cap: carryOverCap,
                      capMinutes: carryOverCapMinutes,
                      expiryMonths: carryOverExpiryMonths,
                    }),
                    typeof carryOverSecondTier === "object" &&
                      carryOverSecondTier !== null
                      ? changedTierOf(
                          carryOverSecondTier as Record<string, unknown>,
                        )
                      : undefined,
                  ),
                  deficitCarries: carryOverDeficit === true,
                  protectedBy: changedProtectorsOf(protectedBy),
                },
                ...(proRate === false && { proRate }),
                ...((accrual === "monthly" || accrual === "upfront") && {
                  accrual,
                }),
                ...(Array.isArray(pausedBy) && {
                  pausedBy: pausedBy.filter(
                    (id): id is string => typeof id === "string",
                  ),
                }),
                ...(changedWaitingPeriodOf(waitingPeriod) && {
                  waitingPeriod: changedWaitingPeriodOf(waitingPeriod),
                }),
                // Only counted, so a kind it doesn't know still counts.
                ...(Array.isArray(schedulingRules) &&
                  schedulingRules.length > 0 && {
                    schedulingRules: schedulingRules as SchedulingRule[],
                  }),
              }
            : doesNotCount),
    },
    (id) => typeNames[id],
    // Its Steps too, as the old figures show nowhere else.
    allowanceInFullText,
  );
  // Each Case in full, in order, as a change to one, or their order, is.
  return cases ? `${summary}: ${casesText(cases, perOccasion.unit)}` : summary;
}

/**
 * A Type's Steps as a Change holds them, their Allowances in the unit it was
 * in when made, or nothing where it had none.
 */
function changedStepsOf(value: unknown): Steps | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { countFrom, list } = value as Record<string, unknown>;
  if (!Array.isArray(list)) return undefined;
  return {
    countFrom:
      stepsCountFrom.find((known) => known === countFrom) ??
      defaultStepsCountFrom,
    list: list.map((step: Record<string, unknown> | null) => ({
      months: Number(step?.months),
      allowance: Number(step?.allowanceMinutes ?? step?.allowance),
    })),
  };
}

/** How a Change says a Type counts per Occasion, or nothing where it doesn't. */
function changedOccasionOf(
  value: unknown,
): Extract<Counting, { per: "occasion" }> | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { unit, proRate, gives } = value as Record<string, unknown>;
  const { cases } = (gives ?? {}) as Record<string, unknown>;
  return {
    per: "occasion",
    unit: occasionUnits.find((known) => known === unit) ?? "days",
    proRate: proRate === true,
    gives: Array.isArray(cases)
      ? {
          cases: cases.map((one: { name?: unknown } | null) => ({
            name: typeof one?.name === "string" ? one.name : "",
            ...amountFromChange(one),
          })),
        }
      : amountFromChange(gives),
  };
}

/** What a Change says an Occasion, or one of its Cases, is given. */
function amountFromChange(value: unknown): OccasionAmount {
  const {
    allowance = null,
    deadline = null,
    mostBlocks = null,
  } = (value ?? {}) as Record<string, unknown>;
  return {
    allowance: numberOrNull(allowance),
    deadline: changedDeadlineOf(deadline),
    mostBlocks: numberOrNull(mostBlocks),
  };
}

/** A Deadline as a Change holds it, or `null` for none. */
function changedDeadlineOf(value: unknown): Deadline | null {
  if (typeof value !== "object" || value === null) return null;
  const { by, count, unit } = value as Record<string, unknown>;
  const kind = deadlineKinds.find((known) => known === by);
  return kind && isWindowCloseUnit(unit)
    ? { by: kind, count: Number(count), unit }
    : null;
}

/**
 * How a Change says a Type counts per Rolling period, its amount in the
 * unit it was in when made, or nothing where it doesn't.
 */
function changedRollingOf(value: unknown): Counting | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { allowance, allowanceMinutes, length, runs, proRate } =
    value as Record<string, unknown>;
  const { count, unit } = (length ?? {}) as Record<string, unknown>;
  const inHours = typeof allowanceMinutes === "number";
  return {
    per: "rolling",
    unit: inHours ? "hours" : "days",
    allowance: Number(inHours ? allowanceMinutes : allowance),
    length: {
      count: Number(count),
      unit: rollingLengthUnits.find((known) => known === unit) ?? "months",
    },
    runs: rollingRuns.find((known) => known === runs) ?? "backward",
    proRate: proRate === true,
  };
}

/** A Waiting period as a Change holds it, or nothing for anything else. */
function changedWaitingPeriodOf(
  value: unknown,
): WaitingPeriodSetting | undefined {
  if (value === "none") return "none";
  if (typeof value !== "object" || value === null) return undefined;
  const { length, unit, variant } = value as Record<string, unknown>;
  return typeof length === "number" &&
    waitingPeriodUnits.includes(unit as WaitingPeriodUnit) &&
    waitingPeriodVariants.includes(variant as WaitingPeriodVariant)
    ? {
        length,
        unit: unit as WaitingPeriodUnit,
        variant: variant as WaitingPeriodVariant,
      }
    : undefined;
}

/**
 * What a Policy Change holds of its Leave year's start, as the Changes view
 * says it: a day and month, by each Worker's Start date, or "From the layer
 * above" when unset.
 */
function leaveYearChangeValue(value: unknown) {
  if (value === null) return "From the layer above";
  const { from, day, month, months } = (value ?? {}) as Record<string, unknown>;
  if (from === "startDate" && typeof months === "number") {
    return leaveYearText({ from, months });
  }
  return typeof day === "number" && typeof month === "number"
    ? leaveYearText({ day, month })
    : rawValue(value);
}

/**
 * What a Policy Change holds of its Holidays, as the Changes view says it:
 * Fixed, Floating into a Type, or "From the layer above" when unset.
 */
function holidaysChangeValue(
  value: unknown,
  typeNames: Record<string, string>,
) {
  if (value === null) return "From the layer above";
  const { kind, typeId } = (value ?? {}) as Record<string, unknown>;
  if (kind === "fixed") return holidaysText({ kind }, () => undefined);
  if (kind === "floating" && typeof typeId === "string") {
    return holidaysText({ kind, typeId }, (id) => typeNames[id]);
  }
  return rawValue(value);
}

/**
 * What a Policy Change holds of its Timesheet, as the Changes view says it:
 * Off, Optional, Required from a date, or "From the layer above" when blank.
 */
function timesheetChangeValue(value: unknown) {
  if (value === null) return "From the layer above";
  const { state, from } = (value ?? {}) as Record<string, unknown>;
  if (state === "off" || state === "optional") return timesheetText({ state });
  if (state === "required" && typeof from === "string") {
    return timesheetText({ state, from });
  }
  return rawValue(value);
}

/** How the Changes view shows each field of a Policy's and a Type's Changes. */
function fieldsOf({
  typeNames,
  accountNames,
}: {
  typeNames: Record<string, string>;
  accountNames: Record<string, string>;
}): Record<string, ChangeField> {
  return {
    country: { label: "Country", format: countryValue },
    accountId: {
      label: "Account",
      format: (value) =>
        typeof value === "string"
          ? (accountNames[value] ?? value)
          : rawValue(value),
    },
    leaveYear: { label: "Leave year starts", format: leaveYearChangeValue },
    // Two lines in a Change from before a Leave year could go by the Start
    // date.
    leaveYearDay: { label: "Leave year starts on day" },
    leaveYearMonth: {
      label: "Leave year starts in",
      format: (value) =>
        typeof value === "number" && monthNames[value - 1]
          ? monthNames[value - 1]
          : rawValue(value),
    },
    holidays: {
      label: "Holidays",
      format: (value) => holidaysChangeValue(value, typeNames),
    },
    timesheet: { label: "Timesheet", format: timesheetChangeValue },
    standardDay: {
      label: "Standard day",
      format: (value) =>
        value === null
          ? "From the layer above"
          : typeof value === "number"
            ? durationText(value)
            : rawValue(value),
    },
    fullTimeWeek: {
      label: "Full-time week",
      format: (value) => {
        if (value === null || value === undefined) {
          return "From the layer above";
        }
        const { days, minutes } = value as Record<string, unknown>;
        return typeof days === "number" && typeof minutes === "number"
          ? fullTimeWeekText({ days, minutes }, 0)
          : rawValue(value);
      },
    },
    name: { label: "Name" },
    family: {
      label: "Family",
      format: (value) =>
        isFamily(value) ? familyNames[value] : rawValue(value),
    },
    archived: { label: "Archived", format: yesNo },
    ...Object.fromEntries(
      Object.entries(typeNames).map(([id, name]) => [
        id,
        { label: name, format: (value) => typeChangeValue(value, typeNames) },
      ]),
    ),
  };
}

/** Removes an empty Policy, which adding it again revives. */
function RemovePolicy({ name }: { name: string }) {
  const fetcher = useFetcher<PolicyFormResult>();
  const refused =
    fetcher.state === "idle" && fetcher.data && "errors" in fetcher.data
      ? fetcher.data.errors.form
      : undefined;
  return (
    <fetcher.Form method="post" className="flex flex-col items-start gap-1">
      <input type="hidden" name="intent" value="remove-policy" />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={fetcher.state !== "idle"}
        aria-label={`Remove ${name}’s Policy`}
      >
        Remove
      </Button>
      {refused && (
        <p role="alert" className="text-sm text-destructive">
          {refused}
        </p>
      )}
    </fetcher.Form>
  );
}

/**
 * A Policy's page, at whichever layer: its heading, how many Workers it's
 * a layer of, then its grid, or its Changes, and under the grid a Country
 * Policy's Account Policies and the Workers under it, a page at a time, with
 * the Leave year each is in and their Entitlements, each opening that Worker
 * in Entitlements. An empty one can be removed.
 */
export function PolicyPage({ data }: { data: PolicyPageData }) {
  const {
    stack,
    types,
    workers,
    workersPaging,
    accounts,
    removable,
    today,
    view,
    changes,
  } = data;
  const policy = stack.at(-1)!;
  const { pathname } = useLocation();
  const isDefault = policy.country === null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <BackToPolicies />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{policy.name}</h2>
          <p className="text-sm text-muted-foreground">
            {workersPaging.total === 1
              ? "1 Worker"
              : `${workersPaging.total} Workers`}
            .{" "}
            {isDefault
              ? "Every Worker starts from this."
              : "Read left to right: each column is what a Type comes to once that Policy has had its say."}{" "}
            Allowance and Accrual changes apply to the whole open Leave year.
          </p>
        </div>
        {removable && <RemovePolicy name={policy.name} />}
      </header>
      <div>
        <TabBar
          label="This Policy"
          tabs={[
            { label: "Settings", href: pathname, current: view === "settings" },
            {
              label: "Changes",
              href: `${pathname}?view=changes`,
              current: view === "changes",
            },
          ]}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        {!changes && <PolicyGrid stack={stack} types={types} today={today} />}
      </div>
      {changes ? (
        <ChangesTab
          changes={changes.changes}
          page={changes.page}
          pages={changes.pages}
          fields={fieldsOf(changes)}
          showArchiveFields
          href={(to) => `${pathname}?view=changes&changes-page=${to}`}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      ) : (
        <>
          {accounts.length > 0 && (
            <section aria-labelledby="accounts-here">
              <h3 id="accounts-here" className="mb-1 text-sm font-medium">
                Accounts with a Policy of their own here
              </h3>
              <ul className="flex flex-wrap gap-2">
                {accounts.map((account) => (
                  <li key={account.id}>
                    <Button asChild variant="outline" size="sm">
                      <Link to={account.href}>{account.name}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="workers-under">
            <h3 id="workers-under" className="mb-1 text-sm font-medium">
              Workers under this Policy
            </h3>
            {workers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody yet.</p>
            ) : (
              <ul
                aria-labelledby="workers-under"
                className="max-w-4xl divide-y text-sm"
              >
                {workers.map((worker) => (
                  <li
                    key={worker.id}
                    className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2"
                  >
                    <Link
                      to={`${sectionPaths.entitlements}?worker=${worker.id}`}
                      className="w-48 font-medium hover:underline"
                    >
                      {worker.name}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {worker.accountId
                        ? (worker.accountName ?? "Unknown account")
                        : "Unallocated"}{" "}
                      ·{" "}
                      {isCountry(worker.country)
                        ? countryName(worker.country)
                        : worker.country}{" "}
                      · {leaveYearsText([worker.leaveYear])}
                    </span>
                    {worker.entitlements.length > 0 && (
                      <span className="flex flex-wrap gap-x-3 text-xs">
                        {worker.entitlements.map((its) => {
                          const { type, unit, entitlement, noneYet } = its;
                          const sum = noneYet
                            ? noneYetText(noneYet, unit)
                            : sumText(entitlement, unit);
                          return (
                            <span key={type.id}>
                              {type.name}{" "}
                              <strong className="font-medium tabular-nums">
                                {noneYet
                                  ? "None yet"
                                  : potAmountText(entitlement.days, unit)}
                              </strong>
                              {sum && (
                                <span className="text-muted-foreground">
                                  {" "}
                                  ({sum})
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {workersPaging.pages > 1 && (
              <div className="mt-2 max-w-4xl">
                <Pager
                  label="Pages of Workers"
                  page={workersPaging.page}
                  pages={workersPaging.pages}
                  href={(to) => `${pathname}?workers-page=${to}`}
                  renderLink={({ href, ...props }) => (
                    <Link to={href} preventScrollReset {...props} />
                  )}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/**
 * A layer with no Policy: says so, with Add, which adds it (an Account's
 * with its Country's, if need be), or revives a removed one.
 */
export function NoPolicy({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <BackToPolicies />
      <h2 className="text-lg font-semibold">No Policy for {name} yet</h2>
      <p className="text-sm text-muted-foreground">
        A new Policy starts empty and changes nothing until it sets a Type or a
        Leave year.
      </p>
      <Form method="post">
        <input type="hidden" name="intent" value="add-policy" />
        <Button type="submit" size="sm">
          <PlusIcon aria-hidden className="size-4" />
          Add
        </Button>
      </Form>
    </div>
  );
}
