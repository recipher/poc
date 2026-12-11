import { Button } from "@poc/ui/components/button";
import { Label } from "@poc/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import {
  BackToSchedules,
  SchedulePayGroupNotFound,
} from "../components/schedule-pay-group-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  schedulePayGroupPageOf,
  useScheduleSearch,
} from "../lib/schedule-search";
import {
  payPeriodLabel,
  schedulablePayPeriods,
  todayInUtc,
  type PayPeriod,
} from "../lib/schedules/pay-periods";
import {
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/schedules-generate";

/**
 * The Pay group to generate Schedules for, the Pay periods it may have
 * them for (from the one containing today, UTC, to the last starting by
 * the end of next year), and its Milestone set's latest version. An
 * Archived Pay group, or one of an Archived Legal Entity, is read-only, so
 * this shows its page; not found for an unknown or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const found = await context
    .get(entitiesDataContext)
    .findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  if (payGroup.archived || legalEntity.archived) {
    throw redirect(schedulePayGroupPageOf(url, payGroup.id));
  }
  const periods = schedulablePayPeriods(payGroup, todayInUtc());
  return {
    payGroup: { id: payGroup.id, name: payGroup.name },
    legalName: legalEntity.legalName,
    periods: periods.map((period) => ({
      first: period.first,
      year: Number(period.first.slice(0, 4)),
      label: payPeriodLabel(period, payGroup.frequency),
    })),
    range: rangeIn(url.searchParams, periods),
    milestoneSet: milestoneSet && {
      name: milestoneSet.name,
      version: milestoneSet.version.number,
    },
  };
}

/**
 * The range the form opens on: `?from=…&to=…` (first days), as Generate
 * again asks for, where both are offered, From no later than To; every
 * offered period otherwise.
 */
function rangeIn(params: URLSearchParams, periods: readonly PayPeriod[]) {
  const offered = new Set(periods.map(({ first }) => first));
  const [from, to] = [params.get("from"), params.get("to")];
  return from && to && offered.has(from) && offered.has(to) && from <= to
    ? { from, to }
    : { from: periods[0]?.first, to: periods.at(-1)?.first };
}

/** Why the form's range can't be generated, as it says it. */
const refusals = {
  outOfRange:
    "Choose From and To from the periods offered, From no later than To. Reload to see today’s.",
  noMilestoneSet:
    "This pay group has no milestone set: choose one for it, or make one its default.",
};

/**
 * Generates the Schedules of the periods from `from` to `to`, then goes to
 * the Pay group's Schedules tab, keeping the list's search. A range that
 * isn't offered (today has moved on since the form opened), or a Pay group
 * with no Milestone set, comes back with why; one Archived since the form
 * opened says so, for the `clientAction` to leave for its page.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const form = await request.formData();
  const entities = context.get(entitiesDataContext);
  const generated = await entities.generateSchedules(params.payGroupId, {
    from: String(form.get("from")),
    to: String(form.get("to")),
  });
  const page = schedulePayGroupPageOf(url, params.payGroupId);
  if (!generated.ok) {
    switch (generated.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "payGroupArchived":
      case "legalEntityArchived": {
        const found = await entities.findSchedulePayGroup(params.payGroupId);
        return {
          archivedName:
            (generated.failure === "payGroupArchived"
              ? found?.payGroup.name
              : found?.legalEntity.legalName) ?? "",
          page,
        } satisfies ArchivedMeanwhile;
      }
      default:
        return data({ refusal: refusals[generated.failure] }, { status: 400 });
    }
  }
  return redirect(page);
}

/**
 * Says it generated the Schedules once it has, or keeps the form as it
 * was, with an error toast, if generating fails unexpectedly; for a Pay
 * group Archived meanwhile, shows its page, saying why.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSaveUnlessArchived(serverAction, request, "payGroupName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Generate schedules for ${loaderData.payGroup.name}`
        : "Schedules",
    },
  ];
}

/**
 * Generate, in place of the Pay group's page: From and To, each a Pay
 * period it may have Schedules for, every one at first; a button for each
 * calendar year, choosing the periods starting in it; how many periods
 * are chosen, and which Milestone set version they'll be built against.
 * Cancel goes back to the Pay group's page.
 */
export default function SchedulesGenerate({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { payGroup, legalName, periods, range, milestoneSet } = loaderData;
  const search = useScheduleSearch();
  const generating = useNavigation().state === "submitting";
  useLeaveUnsaved();
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const years = [...new Set(periods.map(({ year }) => year))];
  const count = periods.filter(
    ({ first }) =>
      from !== undefined && to !== undefined && first >= from && first <= to,
  ).length;
  const refusal =
    actionData && "refusal" in actionData ? actionData.refusal : undefined;

  function chooseYear(year: number) {
    const inYear = periods.filter((period) => period.year === year);
    setFrom(inYear[0]?.first);
    setTo(inYear.at(-1)?.first);
  }

  return (
    <Form method="post" className="flex max-w-xl flex-col gap-6">
      <BackToSchedules />
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          {legalName} · {payGroup.name}
        </p>
        <h2 className="text-xl font-semibold">Generate schedules</h2>
      </header>
      <input type="hidden" name="intent" value="generate" />
      <input type="hidden" name="payGroupName" value={payGroup.name} />
      <div
        role="group"
        aria-labelledby="whole-year"
        className="flex items-center gap-2"
      >
        <span id="whole-year" className="text-sm text-muted-foreground">
          Whole year
        </span>
        {years.map((year) => (
          <Button
            key={year}
            type="button"
            size="xs"
            variant="outline"
            onClick={() => chooseYear(year)}
          >
            {year}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4">
        {(
          [
            ["from", "From", from, setFrom],
            ["to", "To", to, setTo],
          ] as const
        ).map(([name, label, value, set]) => (
          <div key={name} className="flex flex-col gap-2">
            <Label htmlFor={`generate-${name}`}>{label}</Label>
            <Select name={name} value={value} onValueChange={set}>
              <SelectTrigger id={`generate-${name}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periods.map((period) => (
                  <SelectItem key={period.first} value={period.first}>
                    {period.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {count} {count === 1 ? "pay period" : "pay periods"}
        {milestoneSet
          ? `, built against ${milestoneSet.name}, version ${milestoneSet.version}.`
          : ", with no milestone set to build them against."}
      </p>
      {refusal && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {refusal}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={generating || count === 0}>
          Generate
        </Button>
        <Button variant="outline" asChild>
          <Link to={{ pathname: `/schedules/${payGroup.id}`, search }}>
            Cancel
          </Link>
        </Button>
      </div>
    </Form>
  );
}

/** An unknown Pay group: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <SchedulePayGroupNotFound error={error} />;
}
