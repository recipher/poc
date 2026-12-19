import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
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
  type Location,
  redirect,
  type To,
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
import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import type { SchedulePayGroup } from "../data/schedules.server";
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
 * What the form offers: every open Legal Entity, Internal and Accounts',
 * with at least one open Pay group, each with its open Pay groups; and,
 * once `?payGroup=` names one of those, what generating for it needs
 * (`chosenOf`). An unknown, malformed or Archived Pay group, or one of an
 * Archived Legal Entity, is no choice: the form opens with nothing chosen.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [legalEntities, found] = await Promise.all([
    entities.listGeneratableLegalEntities(),
    entities.findSchedulePayGroup(
      url.searchParams.get("payGroup") ?? undefined,
    ),
  ]);
  return {
    legalEntities,
    chosen:
      found && !found.payGroup.archived && !found.legalEntity.archived
        ? await chosenOf(entities, found, url.searchParams)
        : null,
  };
}

/**
 * The Pay group to generate Schedules for, with its Legal Entity, its
 * Cycles to choose from (its Regular cycle, then its open Supplementary
 * cycles, as added), the one `?cycle=` names chosen, the Regular cycle
 * otherwise, the Pay periods that Cycle may have them for (from the one
 * containing today, UTC, to the last starting by the end of next year),
 * and its Milestone set's latest version. With them, the periods
 * generating would skip now, each with why.
 */
async function chosenOf(
  entities: EntitiesData,
  { payGroup, legalEntity, milestoneSet: payGroupSet }: SchedulePayGroup,
  params: URLSearchParams,
) {
  const cycles = (await entities.listPayGroupCycles(payGroup.id)).filter(
    ({ archived }) => !archived,
  );
  const chosen = cycles.find(({ id }) => id === params.get("cycle"));
  const structure = chosen ?? payGroup;
  const milestoneSet = chosen
    ? chosen.milestoneSet &&
      (await entities.findMilestoneSet(chosen.milestoneSet.id))
    : payGroupSet;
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
    legalEntityId: legalEntity.id,
    periods: periods.map((period) => ({
      first: period.first,
      year: Number(period.first.slice(0, 4)),
      label: payPeriodLabel(period, structure.frequency),
    })),
    range: rangeIn(params, periods),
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
 * Generates the Schedules of the Pay group `payGroup`'s Cycle `cycle` (a
 * Supplementary cycle's id, or none for the Regular cycle) for the
 * periods from `from` to `to`, then goes to the Generation's result, in
 * that Pay group's Generations tab, keeping the list's search. A range
 * that isn't offered (today has moved on since the form opened), or a Pay
 * group with no Milestone set, comes back with why; one Archived since the
 * form opened says so, for the `clientAction` to leave for its page.
 */
export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const payGroupId = String(form.get("payGroup") ?? "");
  const entities = context.get(entitiesDataContext);
  const generated = await entities.generateSchedules(
    cycleKeyFrom(
      payGroupId,
      form.get("cycle") === regular ? null : (form.get("cycle") as string),
    ),
    {
      from: String(form.get("from")),
      to: String(form.get("to")),
    },
  );
  const page = schedulePayGroupPageOf(url, payGroupId);
  if (!generated.ok) {
    switch (generated.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "payGroupArchived":
      case "legalEntityArchived": {
        const found = await entities.findSchedulePayGroup(payGroupId);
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
    `/schedules/${payGroupId}/generations/${generated.value.id}${keepScheduleSearch(url.search)}`,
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
  const payGroup = loaderData?.chosen?.payGroup;
  return [
    {
      title: payGroup
        ? `Generate schedules for ${payGroup.name}`
        : "Generate schedules",
    },
  ];
}

/** What the form has chosen, should it have chosen a Pay group. */
type Chosen = NonNullable<Route.ComponentProps["loaderData"]["chosen"]>;

/**
 * The form's own navigations (choosing a Pay group or Cycle, submitting)
 * carry its `form`, the key of the location it opened at, so it stays the
 * same form. Any other way to its address, such as the App header's
 * Generate schedules while it's open, carries none, and opens it afresh.
 */
interface GenerateFormState {
  form: string;
}

/** The form `location` belongs to: its key, unless the form's own. */
function formOf(location: Location): string {
  const state = location.state as GenerateFormState | null;
  return state?.form ?? location.key;
}

/**
 * Opens the form again on `params`, as the form's own navigation,
 * replacing the history entry.
 */
function useFormNavigate() {
  const location = useLocation();
  const navigate = useNavigate();
  return (params: URLSearchParams) => {
    const query = params.toString();
    void navigate(
      { search: query ? `?${query}` : "" },
      {
        replace: true,
        state: { form: formOf(location) } satisfies GenerateFormState,
      },
    );
  };
}

/**
 * Generate, beside the Schedules list, opened on the Pay group `payGroup`
 * names or on none, afresh each time it's opened. The Legal Entity,
 * searched by name, then one of its open Pay groups, choosing which opens
 * the form again on it, afresh; changing the Legal Entity clears the Pay
 * group, or chooses its only one. Once a Pay group is chosen: the Cycle,
 * choosing which opens the form again on its periods, should the Pay group
 * have more than its Regular cycle; From and To, each a Pay period it may
 * have Schedules for, every one at first; a button for each calendar year,
 * choosing the periods starting in it; how many periods are chosen, and
 * which Milestone set version they'll be built against. Until then,
 * Generate is disabled. Cancel goes back to the Pay group's page the form
 * opened on, or the Schedules list if it opened on none.
 */
export default function SchedulesGenerate(props: Route.ComponentProps) {
  return <GenerateForm key={formOf(useLocation())} {...props} />;
}

function GenerateForm({ loaderData, actionData }: Route.ComponentProps) {
  const { legalEntities, chosen } = loaderData;
  const payGroupId = chosen?.payGroup.id ?? null;
  const search = useScheduleSearch();
  const location = useLocation();
  const navigateForm = useFormNavigate();
  useLeaveUnsaved();
  const [openedOn] = useState(payGroupId);
  const [legalEntityId, setLegalEntityId] = useState(
    chosen?.legalEntityId ?? "",
  );
  // A Pay group chosen afresh brings its Legal Entity with it.
  const [shownPayGroupId, setShownPayGroupId] = useState(payGroupId);
  if (shownPayGroupId !== payGroupId) {
    setShownPayGroupId(payGroupId);
    if (chosen) setLegalEntityId(chosen.legalEntityId);
  }
  const payGroups =
    legalEntities.find(({ id }) => id === legalEntityId)?.payGroups ?? [];
  const chosenHere =
    chosen?.legalEntityId === legalEntityId ? chosen : undefined;

  /** Opens the form again on `next`, or none, its Cycle and range afresh. */
  function choosePayGroup(next: string | null) {
    const params = new URLSearchParams(location.search);
    if (next === (params.get("payGroup") || null)) return;
    for (const param of ["cycle", "from", "to"]) params.delete(param);
    if (next === null) params.delete("payGroup");
    else params.set("payGroup", next);
    navigateForm(params);
  }

  function chooseLegalEntity(next: string) {
    if (next === legalEntityId) return;
    setLegalEntityId(next);
    const offered =
      legalEntities.find(({ id }) => id === next)?.payGroups ?? [];
    choosePayGroup(offered.length === 1 ? offered[0]!.id : null);
  }

  const cancel: To = {
    pathname: openedOn ? `/schedules/${openedOn}` : "/schedules",
    search,
  };

  return (
    <Form
      method="post"
      // Submitting stays the same form, as choosing does.
      state={{ form: formOf(location) } satisfies GenerateFormState}
      className="flex max-w-xl flex-col gap-6"
    >
      <header className="flex items-start gap-1">
        <BackToSchedules />
        <h2 className="text-xl leading-9 font-semibold">Generate schedules</h2>
      </header>
      <input type="hidden" name="intent" value="generate" />
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="generate-legal-entity">Legal entity</Label>
          <Combobox
            // Remade on each choice, so it shows the one made here.
            key={legalEntityId}
            id="generate-legal-entity"
            // Posted, but unread: the Pay group names its Legal Entity.
            name="legalEntity"
            placeholder="Choose a legal entity"
            searchPlaceholder="Search legal entities"
            options={legalEntities.map(({ id, legalName }) => ({
              value: id,
              label: legalName,
            }))}
            defaultValue={legalEntityId}
            onValueChange={chooseLegalEntity}
            className="w-full"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="generate-pay-group">Pay group</Label>
          <Select
            value={chosenHere?.payGroup.id ?? ""}
            onValueChange={choosePayGroup}
            disabled={payGroups.length === 0}
          >
            <SelectTrigger id="generate-pay-group" className="w-full">
              <SelectValue placeholder="Choose a pay group" />
            </SelectTrigger>
            <SelectContent>
              {payGroups.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {chosenHere ? (
        // Each Pay group's and Cycle's form starts afresh, on its own periods.
        <GenerateFields
          key={`${chosenHere.payGroup.id}:${chosenHere.cycle ?? regular}`}
          chosen={chosenHere}
          actionData={actionData}
          cancel={cancel}
        />
      ) : (
        <Actions disabled cancel={cancel} />
      )}
    </Form>
  );
}

/** Generate, unless `disabled`, and Cancel, to `cancel`. */
function Actions({ disabled, cancel }: { disabled: boolean; cancel: To }) {
  return (
    <div className="flex gap-2">
      <Button type="submit" disabled={disabled}>
        Generate
      </Button>
      <Button variant="outline" asChild>
        <Link to={cancel}>Cancel</Link>
      </Button>
    </div>
  );
}

/** The chosen Pay group's Cycle, range and pre-check, then the Actions. */
function GenerateFields({
  chosen,
  actionData,
  cancel,
}: {
  chosen: Chosen;
  actionData: Route.ComponentProps["actionData"];
  cancel: To;
}) {
  const { payGroup, periods, range, milestoneSet, unmade, cycles, cycle } =
    chosen;
  const location = useLocation();
  const navigateForm = useFormNavigate();
  const generating = useNavigation().state === "submitting";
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
    <>
      <input type="hidden" name="payGroup" value={payGroup.id} />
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
              navigateForm(params);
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
      <Actions disabled={generating || count === 0} cancel={cancel} />
    </>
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

/**
 * A Pay group unknown when generating: not found, beside the list, as its
 * page is.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <SchedulePayGroupNotFound error={error} />;
}
