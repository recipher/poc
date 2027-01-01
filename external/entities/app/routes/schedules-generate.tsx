import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useState } from "react";
import { useLeaveUnsaved, useSubmission } from "@poc/ui/react-router";
import {
  createPath,
  data,
  Form,
  redirect,
  type To,
  useLocation,
} from "react-router";

import {
  requireLegalEntityManager,
  requireManagedTeams,
  requirePayGroupManager,
} from "../lib/legal-entity-access.server";
import { BulkGenerationFields } from "../components/bulk-generation-fields";
import { GenerateActions } from "../components/generate-actions";
import { PayGroupNotFound } from "../components/not-found";
import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import type { PayGroupLockRefusal } from "../data/schedule-records.server";
import type { SchedulePayGroup } from "../data/schedules.server";
import { UnmadeReasons } from "../components/unmade-reasons";
import {
  generateFormOf,
  useGenerateFormNavigate,
  type GenerateFormState,
} from "../lib/generate-form-navigation";
import {
  bulkGenerationPageAt,
  keepScheduleSearch,
  schedulePayGroupPageOf,
  schedulesPath,
  useScheduleSearch,
} from "../lib/schedule-search";
import {
  all,
  bulkFormOf,
  bulkScopeIn,
  monthsIn,
} from "../lib/schedules/bulk-generation-form";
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
  type ArchivedMeanwhile,
} from "../lib/record-toasts";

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
      ? await bulkFormOf(
          entities,
          legalEntities,
          scope,
          url.searchParams,
          teams,
        )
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
      teams,
      monthsIn(form),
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
        return data({ runningId: started.runningId }, { status: 409 });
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
  return toastSaveUnlessArchived(serverAction, request);
}

export function meta({ loaderData }: Route.MetaArgs) {
  const payGroup = loaderData?.chosen?.payGroup;
  return [
    {
      title: payGroup
        ? `Generate Schedules for ${payGroup.name}`
        : "Generate Schedules",
    },
  ];
}

type Chosen = NonNullable<Route.ComponentProps["loaderData"]["chosen"]>;

/** Chosen one Cycle, so its Pay periods can be. */
type ChosenCycle = Extract<Chosen, { periods: unknown }>;

export default function SchedulesGenerate(props: Route.ComponentProps) {
  return <GenerateForm key={generateFormOf(useLocation())} {...props} />;
}

function GenerateForm({ loaderData, actionData }: Route.ComponentProps) {
  const { legalEntities, chosen, bulk } = loaderData;
  const payGroupId = bulk?.payGroupId ?? chosen?.payGroup.id ?? null;
  const loadedLegalEntityId = bulk?.legalEntityId ?? chosen?.legalEntityId;
  const search = useScheduleSearch();
  const location = useLocation();
  const navigateForm = useGenerateFormNavigate();
  useLeaveUnsaved();
  const refused = {
    refusal:
      actionData && "refusal" in actionData ? actionData.refusal : undefined,
    runningId:
      actionData && "runningId" in actionData
        ? actionData.runningId
        : undefined,
  };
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
    // Hidden Cycles too: they're the other Pay group's.
    for (const param of ["legalEntity", "cycle", "from", "to", "hide"]) {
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
      state={{ form: generateFormOf(location) } satisfies GenerateFormState}
      className="flex max-w-xl flex-col gap-4"
    >
      <h2 className="text-xl font-semibold">Generate Schedules</h2>
      <div className="grid grid-cols-2 gap-4">
        <FormField
          name="legalEntity"
          id="generate-legal-entity"
          label="Legal Entity"
        >
          {(control) => (
            <Combobox
              {...control}
              // Remade on each choice, so it shows the one made here.
              key={legalEntityId}
              // Not posted: a Pay group names its Legal Entity, and a wide
              // choice posts its own.
              placeholder="Choose a Legal Entity"
              searchPlaceholder="Search Legal Entities"
              options={[
                { value: all, label: "All Legal Entities" },
                ...legalEntities.map(({ id, legalName }) => ({
                  value: id,
                  label: legalName,
                })),
              ]}
              defaultValue={legalEntityId}
              onValueChange={chooseLegalEntity}
              className="w-full"
            />
          )}
        </FormField>
        <FormField name="payGroup" id="generate-pay-group" label="Pay group">
          {(control) => (
            <Select
              value={bulkHere?.payGroupId ?? chosenHere?.payGroup.id ?? ""}
              onValueChange={choosePayGroup}
              disabled={payGroups.length === 0}
            >
              <SelectTrigger {...control} className="w-full">
                <SelectValue placeholder="Choose a Pay group" />
              </SelectTrigger>
              <SelectContent>
                {payGroups.map(({ id, name }) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
                <SelectItem value={all}>All Pay groups</SelectItem>
              </SelectContent>
            </Select>
          )}
        </FormField>
      </div>
      {chosenHere && (
        <>
          <input type="hidden" name="payGroup" value={chosenHere.payGroup.id} />
          <CycleSelect chosen={chosenHere} />
        </>
      )}
      {bulkHere ? (
        // Each choice's months start afresh, as they do once a month ends.
        <BulkGenerationFields
          key={`${bulkHere.legalEntityId}:${bulkHere.payGroupId}:${bulkHere.months[0]?.first}`}
          bulk={bulkHere}
          {...refused}
          cancel={cancel}
        />
      ) : chosenHere && "periods" in chosenHere ? (
        // Each Pay group's and Cycle's fields start afresh, on its own periods.
        <GenerateFields
          key={`${chosenHere.payGroup.id}:${chosenHere.cycle ?? regular}`}
          chosen={chosenHere}
          refusal={refused.refusal}
          cancel={cancel}
        />
      ) : (
        <GenerateActions disabled cancel={cancel} />
      )}
    </Form>
  );
}

function CycleSelect({ chosen: { cycles, cycle } }: { chosen: Chosen }) {
  const location = useLocation();
  const navigateForm = useGenerateFormNavigate();
  return (
    <FormField name="cycle" id="generate-cycle" label="Cycle">
      {(control) => (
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
          <SelectTrigger {...control} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {cycles.map(({ id, name }) => (
              <SelectItem key={id ?? regular} value={id ?? regular}>
                {name}
              </SelectItem>
            ))}
            <SelectItem value={all}>All Cycles</SelectItem>
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

function GenerateFields({
  chosen,
  refusal,
  cancel,
}: {
  chosen: ChosenCycle;
  refusal?: string;
  cancel: To;
}) {
  const { periods, range, milestoneSet, unmade } = chosen;
  const { running: generating } = useSubmission({});
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const years = [...new Set(periods.map(({ year }) => year))];
  const count = periods.filter(
    ({ first }) =>
      from !== undefined && to !== undefined && first >= from && first <= to,
  ).length;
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
          <FormField
            key={name}
            name={name}
            id={`generate-${name}`}
            label={label}
          >
            {(control) => (
              <Select name={name} value={value} onValueChange={set}>
                <SelectTrigger {...control} className="w-full">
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
            )}
          </FormField>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {count} {count === 1 ? "Pay period" : "Pay periods"}
        {milestoneSet
          ? `, built against ${milestoneSet.name}, version ${milestoneSet.version}.`
          : ", with no Milestone set to build them against."}
      </p>
      {skipped.length > 0 && <Skipped skipped={skipped} />}
      {refusal && (
        <Alert tone="critical">
          <AlertTitle>{refusal}</AlertTitle>
        </Alert>
      )}
      <GenerateActions disabled={generating || count === 0} cancel={cancel} />
    </>
  );
}

function Skipped({
  skipped,
}: {
  skipped: readonly { reasons: readonly UnmadeReason[] }[];
}) {
  return (
    <Alert role="note" tone="warning" aria-label="Before generating">
      <AlertTitle>
        {skipped.length} of these Pay periods will be skipped:
      </AlertTitle>
      <AlertDescription>
        <UnmadeReasons reasons={skipped.flatMap(({ reasons }) => reasons)} />
      </AlertDescription>
    </Alert>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PayGroupNotFound error={error} />;
}
