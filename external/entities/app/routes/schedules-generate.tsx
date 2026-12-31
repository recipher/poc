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

import type { ManagedTeams } from "../data/legal-entity-access.server";
import {
  requireLegalEntityManager,
  requireManagedTeams,
  requirePayGroupManager,
} from "../lib/legal-entity-access.server";
import {
  BackToSchedules,
  SchedulePayGroupNotFound,
} from "../components/schedule-pay-group-not-found";
import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import type { PayGroupLockRefusal } from "../data/schedule-records.server";
import type {
  GeneratableLegalEntity,
  SchedulePayGroup,
} from "../data/schedules.server";
import { UnmadeReasons } from "../components/unmade-reasons";
import {
  bulkGenerationPageAt,
  keepScheduleSearch,
  schedulePayGroupPageOf,
  schedulesPath,
  useScheduleSearch,
} from "../lib/schedule-search";
import type {
  BulkGenerationScope,
  Months,
} from "../lib/schedules/bulk-generations";
import {
  generateRefusalWords,
  nothingCoveredWords,
} from "../lib/schedules/refusals";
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
  const teams = await requireManagedTeams(context);
  const entities = context.get(entitiesDataContext);
  const [legalEntities, found] = await Promise.all([
    entities.listGeneratableLegalEntities(teams),
    entities.findSchedulePayGroup(
      url.searchParams.get("payGroup") ?? undefined,
    ),
  ]);
  const scope = bulkScopeIn(url.searchParams);
  return {
    legalEntities,
    chosen:
      found &&
      legalEntities.some(({ payGroups }) =>
        payGroups.some(({ id }) => id === found.payGroup.id),
      )
        ? await chosenOf(entities, found, url.searchParams)
        : null,
    bulk: scope
      ? await bulkOf(entities, legalEntities, scope, url.searchParams, teams)
      : null,
  };
}

/** "All", as a field's value and in the address. No id is it, as each is a ULID. */
const all = "all";

/** What a choice of all legal entities, pay groups or cycles covers, if it is one. */
function bulkScopeIn(
  fields: URLSearchParams | FormData,
): BulkGenerationScope | undefined {
  const field = (name: string) => String(fields.get(name) ?? "");
  if (field("legalEntity") === all) return { kind: "all-legal-entities" };
  if (field("payGroup") === all) {
    return { kind: "legal-entity", legalEntityId: field("legalEntity") };
  }
  return field("cycle") === all
    ? { kind: "pay-group", payGroupId: field("payGroup") }
    : undefined;
}

/** The form for `scope`: `null` when it's of nothing the User may choose. */
async function bulkOf(
  entities: EntitiesData,
  legalEntities: readonly GeneratableLegalEntity[],
  scope: BulkGenerationScope,
  params: URLSearchParams,
  teams: ManagedTeams,
) {
  const chosen = bulkChoiceOf(legalEntities, scope);
  if (!chosen) return null;
  // A calendar month each, from the current one to the last schedulable.
  const months = schedulablePayPeriods(
    { frequency: "monthly", periodStart: null },
    todayInUtc(),
  );
  const monthIn = (name: string) =>
    months.find(({ first }) => first === params.get(name))?.first;
  const range = {
    from: monthIn("from") ?? months[0]!.first,
    to: monthIn("to") ?? months.at(-1)!.first,
  };
  return {
    ...chosen,
    months: months.map((month) => ({
      first: month.first,
      label: payPeriodLabel(month, "monthly"),
    })),
    range,
    size: await entities.sizeOfBulkGeneration(scope, range, teams),
  };
}

/** What the form's fields show for `scope`, and what its toast calls it. */
function bulkChoiceOf(
  legalEntities: readonly GeneratableLegalEntity[],
  scope: BulkGenerationScope,
) {
  if (scope.kind === "all-legal-entities") {
    return { legalEntityId: all, payGroupId: all, name: "all legal entities" };
  }
  if (scope.kind === "legal-entity") {
    const legalEntity = legalEntities.find(
      ({ id }) => id === scope.legalEntityId,
    );
    return (
      legalEntity && {
        legalEntityId: legalEntity.id,
        payGroupId: all,
        name: legalEntity.legalName,
      }
    );
  }
  for (const { id, payGroups } of legalEntities) {
    const payGroup = payGroups.find(({ id }) => id === scope.payGroupId);
    if (payGroup) {
      return {
        legalEntityId: id,
        payGroupId: payGroup.id,
        name: payGroup.name,
      };
    }
  }
  return undefined;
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
  if (params.get("cycle") === all) return { ...about, cycle: all };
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

export async function action({ request, url, context }: Route.ActionArgs) {
  const form = await request.formData();
  const payGroupId = String(form.get("payGroup") ?? "");
  const entities = context.get(entitiesDataContext);
  const page = schedulePayGroupPageOf(url, payGroupId);
  const scope = bulkScopeIn(form);
  if (scope) {
    const teams = await requireManagedTeams(context, { mutation: true });
    if (scope.kind === "legal-entity") {
      await requireLegalEntityManager(context, scope.legalEntityId, {
        mutation: true,
      });
    } else if (scope.kind === "pay-group") {
      await requirePayGroupManager(context, scope.payGroupId, {
        mutation: true,
      });
    }
    const started = await entities.startBulkGeneration(
      scope,
      monthsIn(form),
      teams,
    );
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
    switch (started.failure) {
      case "alreadyRunning":
        return data({ running: started.running }, { status: 409 });
      case "nothingCovered":
        return data({ refusal: nothingCoveredWords }, { status: 409 });
      default:
        return scope.kind === "legal-entity"
          ? {
              archivedName: await legalNameOf(entities, scope.legalEntityId),
              page: `${schedulesPath}${keepScheduleSearch(url.search)}`,
            }
          : goneMeanwhile(entities, payGroupId, started.failure, page);
    }
  }
  await requirePayGroupManager(context, payGroupId, { mutation: true });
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

/** The months a wide choice submits, each by its first day. */
function monthsIn(form: FormData): Months {
  const month = (name: string) => {
    const first = String(form.get(name));
    if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(first)) {
      throw data(null, { status: 400 });
    }
    return first;
  };
  return { from: month("from"), to: month("to") };
}

/** The legal name of the Legal Entity `id`, or a 404 when there's none. */
async function legalNameOf(entities: EntitiesData, id: string) {
  const legalEntity = await entities.findLegalEntity(id);
  if (!legalEntity) throw data(null, { status: 404 });
  return legalEntity.legalName;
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
  return toastSaveUnlessArchived(serverAction, request, "generatingFor");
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

type Bulk = NonNullable<Route.ComponentProps["loaderData"]["bulk"]>;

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
  const { legalEntities, chosen, bulk } = loaderData;
  const payGroupId = bulk?.payGroupId ?? chosen?.payGroup.id ?? null;
  const loadedLegalEntityId = bulk?.legalEntityId ?? chosen?.legalEntityId;
  const search = useScheduleSearch();
  const location = useLocation();
  const navigateForm = useFormNavigate();
  useLeaveUnsaved();
  const [openedOn] = useState(chosen?.payGroup.id);
  const [legalEntityId, setLegalEntityId] = useState(loadedLegalEntityId ?? "");
  const loaded = `${loadedLegalEntityId}:${payGroupId}`;
  const [shown, setShown] = useState(loaded);
  if (shown !== loaded) {
    setShown(loaded);
    if (loadedLegalEntityId) setLegalEntityId(loadedLegalEntityId);
  }
  const payGroups =
    legalEntities.find(({ id }) => id === legalEntityId)?.payGroups ?? [];
  const chosenHere =
    chosen?.legalEntityId === legalEntityId ? chosen : undefined;
  const bulkHere = bulk?.legalEntityId === legalEntityId ? bulk : undefined;

  function chooseFields(next: { legalEntity?: string; payGroup?: string }) {
    const params = new URLSearchParams(location.search);
    if (
      next.payGroup === (params.get("payGroup") || undefined) &&
      next.legalEntity === (params.get("legalEntity") || undefined)
    ) {
      return;
    }
    for (const param of ["legalEntity", "cycle", "from", "to"]) {
      params.delete(param);
    }
    if (next.legalEntity) params.set("legalEntity", next.legalEntity);
    if (next.payGroup) params.set("payGroup", next.payGroup);
    else params.delete("payGroup");
    navigateForm(params);
  }

  function choosePayGroup(next: string) {
    chooseFields(
      next === all
        ? { legalEntity: legalEntityId, payGroup: all }
        : { payGroup: next },
    );
  }

  function chooseLegalEntity(next: string) {
    if (next === legalEntityId) return;
    setLegalEntityId(next);
    if (next === all) return chooseFields({ legalEntity: all });
    const offered =
      legalEntities.find(({ id }) => id === next)?.payGroups ?? [];
    chooseFields(offered.length === 1 ? { payGroup: offered[0]!.id } : {});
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
            // Not posted: a Pay group names its Legal Entity, and a wide
            // choice posts its own.
            placeholder="Choose a legal entity"
            searchPlaceholder="Search legal entities"
            options={[
              { value: all, label: "All legal entities" },
              ...legalEntities.map(({ id, legalName }) => ({
                value: id,
                label: legalName,
              })),
            ]}
            defaultValue={legalEntityId}
            onValueChange={chooseLegalEntity}
            className="w-full"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="generate-pay-group">Pay group</Label>
          <Select
            value={bulkHere?.payGroupId ?? chosenHere?.payGroup.id ?? ""}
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
              <SelectItem value={all}>All pay groups</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {chosenHere && (
        <>
          <input type="hidden" name="payGroup" value={chosenHere.payGroup.id} />
          <CycleSelect chosen={chosenHere} />
        </>
      )}
      {bulkHere ? (
        // Each choice's months start afresh, as they do once a month ends.
        <BulkFields
          key={`${bulkHere.legalEntityId}:${bulkHere.payGroupId}:${bulkHere.months[0]?.first}`}
          bulk={bulkHere}
          actionData={actionData}
          cancel={cancel}
        />
      ) : chosenHere && "periods" in chosenHere ? (
        // Each Pay group's and Cycle's fields start afresh, on its own periods.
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
          <SelectItem value={all}>All cycles</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

const countOf = (count: number, noun: string) =>
  `${count} ${count === 1 ? noun : `${noun}s`}`;

/** The rest of the form for a choice that starts a Bulk generation. */
function BulkFields({
  bulk: { legalEntityId, payGroupId, name, months, range, size },
  actionData,
  cancel,
}: {
  bulk: Bulk;
  actionData: Route.ComponentProps["actionData"];
  cancel: To;
}) {
  const search = useScheduleSearch();
  const location = useLocation();
  const navigateForm = useFormNavigate();
  const starting = useNavigation().state === "submitting";
  const [{ from, to }, setMonths] = useState(range);
  // The size is of the months last loaded, so not yet of ones just chosen.
  const counted = from === range.from && to === range.to;
  const refusal =
    actionData && "refusal" in actionData ? actionData.refusal : undefined;
  const running =
    actionData && "running" in actionData ? actionData.running : undefined;

  function chooseMonths(next: { from: string; to: string }) {
    setMonths(next);
    const params = new URLSearchParams(location.search);
    params.set("from", next.from);
    params.set("to", next.to);
    navigateForm(params);
  }

  return (
    <>
      <input type="hidden" name="intent" value="generate-all" />
      <input type="hidden" name="generatingFor" value={name} />
      {payGroupId === all && (
        <>
          <input type="hidden" name="legalEntity" value={legalEntityId} />
          <input type="hidden" name="payGroup" value={all} />
        </>
      )}
      <div className="grid grid-cols-2 gap-4">
        {(
          [
            ["from", "From month", from],
            ["to", "To month", to],
          ] as const
        ).map(([field, label, value]) => (
          <div key={field} className="flex flex-col gap-2">
            <Label htmlFor={`generate-${field}`}>{label}</Label>
            <Select
              name={field}
              value={value}
              onValueChange={(next) =>
                chooseMonths({ from, to, [field]: next })
              }
            >
              <SelectTrigger id={`generate-${field}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map(({ first, label }) => (
                  <SelectItem key={first} value={first}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {counted
          ? `${countOf(size.cycles, "cycle")} in ${countOf(size.payGroups, "pay group")}, generated in the background.`
          : "Counting cycles…"}
      </p>
      {refusal && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {refusal}
        </p>
      )}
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
      <Actions
        disabled={starting || !counted || size.cycles === 0}
        cancel={cancel}
      />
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
      <input type="hidden" name="generatingFor" value={chosen.payGroup.name} />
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
