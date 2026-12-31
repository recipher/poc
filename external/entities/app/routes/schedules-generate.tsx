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
  createPath,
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
import type { PayGroupLockRefusal } from "../data/schedule-records.server";
import type { SchedulePayGroup } from "../data/schedules.server";
import { UnmadeReasons } from "../components/unmade-reasons";
import {
  bulkGenerationPageAt,
  keepScheduleSearch,
  schedulePayGroupPageOf,
  schedulesPath,
  useScheduleSearch,
} from "../lib/schedule-search";
import { generateRefusalWords } from "../lib/schedules/refusals";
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

async function chosenOf(
  entities: EntitiesData,
  { payGroup, legalEntity, milestoneSet: payGroupSet }: SchedulePayGroup,
  params: URLSearchParams,
) {
  const cycles = (await entities.listPayGroupCycles(payGroup.id)).filter(
    ({ archived }) => !archived,
  );
  const about = {
    cycles: [
      { id: null, name: "Regular" },
      ...cycles.map(({ id, name }) => ({ id, name })),
    ],
    payGroup: { id: payGroup.id, name: payGroup.name },
    legalEntityId: legalEntity.id,
  };
  if (params.get("cycle") === allCycles) return { ...about, cycle: allCycles };
  const chosen = cycles.find(({ id }) => id === params.get("cycle"));
  const structure = chosen ?? payGroup;
  const milestoneSet = chosen
    ? chosen.milestoneSet &&
      (await entities.findMilestoneSet(chosen.milestoneSet.id))
    : payGroupSet;
  const periods = schedulablePayPeriods(structure, todayInUtc());
  return {
    ...about,
    unmade: await entities.unmadePeriods(cycleKeyFrom(payGroup.id, chosen?.id)),
    cycle: chosen?.id ?? null,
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

function rangeIn(params: URLSearchParams, periods: readonly PayPeriod[]) {
  const offered = new Set(periods.map(({ first }) => first));
  const [from, to] = [params.get("from"), params.get("to")];
  return from && to && offered.has(from) && offered.has(to) && from <= to
    ? { from, to }
    : { from: periods[0]?.first, to: periods.at(-1)?.first };
}

/** The Regular cycle's value in the Cycle select, which takes no blank. */
const regular = "regular";

/** All cycles' value there, and in the address. No id is it, as each is a ULID. */
const allCycles = "all";

export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const payGroupId = String(form.get("payGroup") ?? "");
  const entities = context.get(entitiesDataContext);
  const page = schedulePayGroupPageOf(url, payGroupId);
  if (form.get("cycle") === allCycles) {
    const started = await entities.startBulkGeneration({
      kind: "pay-group",
      payGroupId,
    });
    if (started.ok) {
      return redirect(
        createPath(
          bulkGenerationPageAt(
            started.value.id,
            keepScheduleSearch(url.search),
          ),
        ),
      );
    }
    return started.failure === "alreadyRunning"
      ? data({ running: started.running }, { status: 409 })
      : goneMeanwhile(entities, payGroupId, started.failure, page);
  }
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
  if (!generated.ok) {
    switch (generated.failure) {
      case "notFound":
      case "payGroupArchived":
      case "legalEntityArchived":
        return goneMeanwhile(entities, payGroupId, generated.failure, page);
      default:
        return data(
          { refusal: generateRefusalWords[generated.failure] },
          { status: 400 },
        );
    }
  }
  return redirect(
    `${schedulesPath}/${payGroupId}/generations/${generated.value.id}${keepScheduleSearch(url.search)}`,
  );
}

/** Answers for a Pay group that can't be generated for any more. */
async function goneMeanwhile(
  entities: EntitiesData,
  payGroupId: string,
  failure: PayGroupLockRefusal,
  page: string,
): Promise<ArchivedMeanwhile> {
  if (failure === "notFound") throw data(null, { status: 404 });
  const found = await entities.findSchedulePayGroup(payGroupId);
  return {
    archivedName:
      (failure === "payGroupArchived"
        ? found?.payGroup.name
        : found?.legalEntity.legalName) ?? "",
    page,
  };
}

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

type Chosen = NonNullable<Route.ComponentProps["loaderData"]["chosen"]>;

/** Chosen one Cycle, so its Pay periods can be. */
type ChosenCycle = Extract<Chosen, { periods: unknown }>;

/**
 * The form's own navigations (choosing a Pay group or Cycle, submitting)
 * carry its `form`, the key of the location it opened at, so it stays the
 * same form. Any other way to its address, such as the App header's
 * Generate schedules while it's open, carries none, and opens it afresh.
 */
interface GenerateFormState {
  form: string;
}

function formOf(location: Location): string {
  const state = location.state as GenerateFormState | null;
  return state?.form ?? location.key;
}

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
  const [shownPayGroupId, setShownPayGroupId] = useState(payGroupId);
  if (shownPayGroupId !== payGroupId) {
    setShownPayGroupId(payGroupId);
    if (chosen) setLegalEntityId(chosen.legalEntityId);
  }
  const payGroups =
    legalEntities.find(({ id }) => id === legalEntityId)?.payGroups ?? [];
  const chosenHere =
    chosen?.legalEntityId === legalEntityId ? chosen : undefined;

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
    pathname: openedOn ? `${schedulesPath}/${openedOn}` : schedulesPath,
    search,
  };

  return (
    <Form
      method="post"
      state={{ form: formOf(location) } satisfies GenerateFormState}
      className="flex max-w-xl flex-col gap-6"
    >
      <header className="flex items-start gap-1">
        <BackToSchedules />
        <h2 className="text-xl leading-9 font-semibold">Generate schedules</h2>
      </header>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="generate-legal-entity">Legal entity</Label>
          <Combobox
            // Remade on each choice, so it shows the one made here.
            key={legalEntityId}
            id="generate-legal-entity"
            // Not posted: the Pay group names its Legal Entity.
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
        <>
          <input type="hidden" name="payGroup" value={chosenHere.payGroup.id} />
          <input
            type="hidden"
            name="payGroupName"
            value={chosenHere.payGroup.name}
          />
          <CycleSelect chosen={chosenHere} />
          {"periods" in chosenHere ? (
            // Each Pay group's and Cycle's fields start afresh, on its own periods.
            <GenerateFields
              key={`${chosenHere.payGroup.id}:${chosenHere.cycle ?? regular}`}
              chosen={chosenHere}
              actionData={actionData}
              cancel={cancel}
            />
          ) : (
            <BulkFields
              key={chosenHere.payGroup.id}
              actionData={actionData}
              cancel={cancel}
            />
          )}
        </>
      ) : (
        <Actions disabled cancel={cancel} />
      )}
    </Form>
  );
}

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

function CycleSelect({ chosen: { cycles, cycle } }: { chosen: Chosen }) {
  const location = useLocation();
  const navigateForm = useFormNavigate();
  return (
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
          <SelectItem value={allCycles}>All cycles</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

/** The rest of the form for a choice that starts a Bulk generation. */
function BulkFields({
  actionData,
  cancel,
}: {
  actionData: Route.ComponentProps["actionData"];
  cancel: To;
}) {
  const search = useScheduleSearch();
  const starting = useNavigation().state === "submitting";
  const running =
    actionData && "running" in actionData ? actionData.running : undefined;
  return (
    <>
      <input type="hidden" name="intent" value="generate-all" />
      <p className="text-sm text-muted-foreground">
        Every pay period from the current one to the end of next year, in the
        background.
      </p>
      {running && (
        <p role="alert" className="text-sm font-medium text-destructive">
          You have a bulk generation running, and can start another once it
          ends.{" "}
          <Link
            to={bulkGenerationPageAt(running, search)}
            className="underline"
          >
            See how it’s doing
          </Link>
        </p>
      )}
      <Actions disabled={starting} cancel={cancel} />
    </>
  );
}

function GenerateFields({
  chosen,
  actionData,
  cancel,
}: {
  chosen: ChosenCycle;
  actionData: Route.ComponentProps["actionData"];
  cancel: To;
}) {
  const { periods, range, milestoneSet, unmade } = chosen;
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
      <input type="hidden" name="intent" value="generate" />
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

function Skipped({
  skipped,
}: {
  skipped: readonly { reasons: readonly UnmadeReason[] }[];
}) {
  return (
    <div
      role="note"
      aria-label="Before generating"
      className="flex flex-col gap-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950"
    >
      <p className="font-medium">
        {skipped.length} of these pay periods will be skipped:
      </p>
      <UnmadeReasons reasons={skipped.flatMap(({ reasons }) => reasons)} />
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <SchedulePayGroupNotFound error={error} />;
}
