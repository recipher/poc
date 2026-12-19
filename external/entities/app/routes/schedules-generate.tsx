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
import {
  data,
  Form,
  Link,
  redirect,
  useLocation,
  useNavigate,
  useNavigation,
} from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import {
  BackToSchedules,
  SchedulePayGroupNotFound,
} from "../components/schedule-pay-group-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  keepScheduleSearch,
  schedulePayGroupPageOf,
  useScheduleSearch,
} from "../lib/schedule-search";
import { listInWords, unmadeReasonWords } from "../lib/schedules/generations";
import {
  payPeriodLabel,
  schedulablePayPeriods,
  todayInUtc,
  type PayPeriod,
} from "../lib/schedules/pay-periods";
import { cycleKeyFrom } from "../lib/schedules/schedule-keys";
import {
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { UnmadeReason } from "../lib/schedules/schedule";

import type { Route } from "./+types/schedules-generate";

/**
 * The Pay group to generate Schedules for, its Cycles to choose from (its
 * Regular cycle, then its open Supplementary cycles, as added), the one
 * `?cycle=` names chosen, the Regular cycle otherwise, the Pay periods
 * that Cycle may have them for (from the one containing today, UTC, to
 * the last starting by the end of next year), and its Milestone set's
 * latest version. An Archived Pay group, or one of an Archived Legal
 * Entity, is read-only, so this shows its page; not found for an unknown
 * or malformed id. With them, the periods generating would skip now, each
 * with why.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity } = found;
  if (payGroup.archived || legalEntity.archived) {
    throw redirect(schedulePayGroupPageOf(url, payGroup.id));
  }
  const cycles = (await entities.listPayGroupCycles(payGroup.id)).filter(
    ({ archived }) => !archived,
  );
  const chosen = cycles.find(({ id }) => id === url.searchParams.get("cycle"));
  const structure = chosen ?? payGroup;
  const milestoneSet = chosen
    ? chosen.milestoneSet &&
      (await entities.findMilestoneSet(chosen.milestoneSet.id))
    : found.milestoneSet;
  const periods = schedulablePayPeriods(structure, todayInUtc());
  return {
    // The pre-check: the periods generating would skip now, and why.
    unmade: await entities.unmadePeriods(cycleKeyFrom(payGroup.id, chosen?.id)),
    cycles: [
      { id: null, name: "Regular" },
      ...cycles.map(({ id, name }) => ({ id, name })),
    ],
    cycle: chosen?.id ?? null,
    payGroup: { id: payGroup.id, name: payGroup.name },
    legalName: legalEntity.legalName,
    periods: periods.map((period) => ({
      first: period.first,
      year: Number(period.first.slice(0, 4)),
      label: payPeriodLabel(period, structure.frequency),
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

/** The Regular cycle's value in the Cycle select, which takes no blank. */
const regular = "regular";

/** Why the form's range can't be generated, as it says it. */
const refusals = {
  outOfRange:
    "Choose From and To from the periods offered, From no later than To. Reload to see today’s.",
  noMilestoneSet:
    "This cycle has no milestone set: choose one for it, or make one its default.",
  supplementaryCycleArchived:
    "This cycle has been archived, so its schedules can’t be generated.",
};

/**
 * Generates the Schedules of the Cycle `cycle` (a Supplementary cycle's
 * id, or none for the Regular cycle) for the periods from `from` to `to`,
 * then goes to
 * the Generation's result, in the Pay group's Generations tab, keeping
 * the list's search. A range that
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
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const entities = context.get(entitiesDataContext);
  const generated = await entities.generateSchedules(
    cycleKeyFrom(
      params.payGroupId,
      form.get("cycle") === regular ? null : (form.get("cycle") as string),
    ),
    {
      from: String(form.get("from")),
      to: String(form.get("to")),
    },
  );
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
  return redirect(
    `/schedules/${params.payGroupId}/generations/${generated.value.id}${keepScheduleSearch(url.search)}`,
  );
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
 * Generate, in place of the Pay group's page: the Cycle, choosing which
 * opens the form again on its periods, should the Pay group have more
 * than its Regular cycle; From and To, each a Pay
 * period it may have Schedules for, every one at first; a button for each
 * calendar year, choosing the periods starting in it; how many periods
 * are chosen, and which Milestone set version they'll be built against.
 * Cancel goes back to the Pay group's page.
 */
export default function SchedulesGenerate(props: Route.ComponentProps) {
  // Each Cycle's form starts afresh, on its own periods.
  return <GenerateForm key={props.loaderData.cycle ?? regular} {...props} />;
}

function GenerateForm({ loaderData, actionData }: Route.ComponentProps) {
  const {
    payGroup,
    legalName,
    periods,
    range,
    milestoneSet,
    unmade,
    cycles,
    cycle,
  } = loaderData;
  const search = useScheduleSearch();
  const location = useLocation();
  const navigate = useNavigate();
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
  const skipped = unmade.filter(
    ({ first }) =>
      from !== undefined && to !== undefined && first >= from && first <= to,
  );

  function chooseYear(year: number) {
    const inYear = periods.filter((period) => period.year === year);
    setFrom(inYear[0]?.first);
    setTo(inYear.at(-1)?.first);
  }

  return (
    <Form method="post" className="flex max-w-xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex items-start gap-1">
          <BackToSchedules />
          <h2 className="text-xl leading-9 font-semibold">
            Generate schedules
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {legalName} · {payGroup.name}
        </p>
      </header>
      <input type="hidden" name="intent" value="generate" />
      <input type="hidden" name="payGroupName" value={payGroup.name} />
      {cycles.length > 1 && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="generate-cycle">Cycle</Label>
          <Select
            name="cycle"
            value={cycle ?? regular}
            onValueChange={(next) => {
              const params = new URLSearchParams(location.search);
              params.delete("from");
              params.delete("to");
              if (next === regular) params.delete("cycle");
              else params.set("cycle", next);
              const query = params.toString();
              void navigate(
                { search: query ? `?${query}` : "" },
                { replace: true },
              );
            }}
          >
            <SelectTrigger id="generate-cycle" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {cycles.map(({ id, name }) => (
                <SelectItem key={id ?? regular} value={id ?? regular}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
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
      {skipped.length > 0 && <Skipped skipped={skipped} />}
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

/**
 * The pre-check: how many of the chosen periods generating would skip,
 * and why, each reason once: the Country-years Entities doesn't hold, then
 * each missing Party and each Milestone's Parties with no working day.
 */
function Skipped({
  skipped,
}: {
  skipped: readonly { reasons: readonly UnmadeReason[] }[];
}) {
  const reasons = skipped.flatMap(({ reasons }) => reasons);
  const countryYears = [
    ...new Set(
      reasons
        .filter(({ kind }) => kind === "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ].sort();
  const parties = [
    ...new Set(
      reasons
        .filter(({ kind }) => kind !== "missing-country-year")
        .map(unmadeReasonWords),
    ),
  ];
  return (
    <div
      role="note"
      aria-label="Before generating"
      className="flex flex-col gap-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950"
    >
      <p className="font-medium">
        {skipped.length} of these pay periods will be skipped:
      </p>
      <ul className="list-disc pl-5">
        {countryYears.length > 0 && (
          <li>
            Entities doesn’t hold the Holidays for {listInWords(countryYears)}
          </li>
        )}
        {parties.map((party) => (
          <li key={party}>{party}</li>
        ))}
      </ul>
    </div>
  );
}

/** An unknown Pay group: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <SchedulePayGroupNotFound error={error} />;
}
