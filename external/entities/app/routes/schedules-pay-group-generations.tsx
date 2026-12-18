import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { data, Link } from "react-router";

import { ApproveSchedules } from "../components/approve-schedules";
import { entitiesDataContext } from "../data/legal-entities.server";
import { isAdministrator, requireAdministrator } from "../lib/fga.server";
import type { DraftNow } from "../data/schedule-generations.server";
import { useScheduleSearch } from "../lib/schedule-search";
import {
  draftedSummary,
  unmadeReasonWords,
} from "../lib/schedules/generations";
import {
  payPeriodContaining,
  payPeriodLabel,
} from "../lib/schedules/pay-periods";
import { draftReviewOf } from "../lib/schedules/replacement";
import { cycleKeyFrom, offCycleKeyOf } from "../lib/schedules/schedule-keys";

import type { Route } from "./+types/schedules-pay-group-generations";

/** When a Generation ran, `11 Dec 2026, 16:42`, in UTC. */
const whenFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

/** What has become of a Draft, in words. */
function nowInWords(now: DraftNow) {
  switch (now.state) {
    case "draft":
      return "Draft";
    case "approved":
      return `Approved as version ${now.number}`;
    case "discarded":
      return "Discarded";
    case "replaced":
      return "Replaced";
  }
}

/**
 * The Pay group's Generations, of every Cycle and Off-cycle, newest
 * first: each one's Cycle, "Regular" or its Supplementary cycle's name, or
 * "Off-cycle", its range, by the Cycle's own Pay periods (an
 * Off-cycle's name, for its one Schedule), a summary
 * of what it drafted, who ran it and when, and its drafted, unchanged
 * (matching Live or its Draft) and skipped counts; and, for the one
 * `generationId` names, its result: the periods it drafted (New, or
 * Replaces version n), left unchanged, and skipped (with why), each Draft
 * as it is now, and its Drafts still to approve, with their review.
 * Drafts are approved only while neither the Pay group nor its Legal
 * Entity is Archived. Not found for an unknown or malformed Pay group id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  // How a Pay group's Schedules were made is an Administrator's alone.
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity } = found;
  const [listed, cycles, offCycles] = await Promise.all([
    entities.listGenerations(payGroup.id),
    entities.listPayGroupCycles(payGroup.id),
    entities.listPayGroupOffCycles(payGroup.id),
  ]);
  const cyclesById = new Map(cycles.map((cycle) => [cycle.id, cycle]));
  const offCyclesById = new Map(
    offCycles.map((offCycle) => [offCycle.id, offCycle]),
  );
  // An Off-cycle's Generation, as a Cycle's of one period, by its slot.
  const offCycleSlot = "";
  const generations = listed.map((generation) =>
    generation.kind === "cycle"
      ? generation
      : {
          ...generation,
          supplementaryCycleId: null,
          from: offCycleSlot,
          to: offCycleSlot,
          periods: [{ first: offCycleSlot, ...generation.outcome }],
        },
  );
  // The Schedules of each Cycle with a Generation, by its Supplementary
  // cycle's id, `null` for the Regular cycle.
  const cycleIds = [
    ...new Set(
      listed.flatMap((generation) =>
        generation.kind === "cycle" ? [generation.supplementaryCycleId] : [],
      ),
    ),
  ];
  // And of each Off-cycle with one, by its id.
  const offCycleSchedulesOf = new Map(
    await Promise.all(
      [
        ...new Set(
          listed.flatMap((generation) =>
            generation.kind === "off-cycle" ? [generation.offCycleId] : [],
          ),
        ),
      ].map(
        async (id) =>
          [
            id,
            await entities.listOffCycleSchedules(
              offCycleKeyOf(payGroup.id, id),
            ),
          ] as const,
      ),
    ),
  );
  const schedulesOf = new Map(
    await Promise.all(
      cycleIds.map(
        async (id) =>
          [
            id,
            await entities.listCycleSchedules(cycleKeyFrom(payGroup.id, id)),
          ] as const,
      ),
    ),
  );
  const reviewOf = (
    generation: (typeof generations)[number],
    first: string,
  ) => {
    const { draft, versions = [] } =
      generation.kind === "off-cycle"
        ? (offCycleSchedulesOf.get(generation.offCycleId) ?? {})
        : (schedulesOf
            .get(generation.supplementaryCycleId)
            ?.find((period) => period.first === first) ?? {});
    const live = versions[0]?.state === "live" ? versions[0] : undefined;
    return draft && draftReviewOf(draft, live);
  };

  return {
    payGroupId: payGroup.id,
    payGroupName: payGroup.name,
    // Only an Administrator approves, and not while it or its Legal
    // Entity is Archived.
    approves:
      !payGroup.archived &&
      !legalEntity.archived &&
      (await isAdministrator(context)),
    generations: generations.map((generation) => {
      const offCycle =
        generation.kind === "off-cycle"
          ? offCyclesById.get(generation.offCycleId)
          : undefined;
      const cycle =
        generation.supplementaryCycleId === null
          ? undefined
          : cyclesById.get(generation.supplementaryCycleId);
      const structure = cycle ?? payGroup;
      // An Off-cycle's one Schedule is labelled by its name.
      const periodOf = (first: string) => {
        if (generation.kind === "off-cycle") {
          const name = offCycle?.name ?? generation.offCycleId;
          return { first, last: first, label: name };
        }
        const period = payPeriodContaining(structure, first);
        return {
          ...period,
          label: payPeriodLabel(period, structure.frequency),
        };
      };
      const periods = generation.periods.map((outcome) => ({
        ...outcome,
        ...periodOf(outcome.first),
      }));
      const from = periodOf(generation.from).label;
      const to = periodOf(generation.to).label;
      // An Off-cycle's Generation is headed by its name, and holds no range:
      // its record keeps no date, and the Off-cycle may be re-dated since.
      const offCycleName =
        generation.kind === "off-cycle"
          ? (offCycle?.name ?? generation.offCycleId)
          : undefined;
      const count = (...kinds: string[]) =>
        periods.filter(({ kind }) => kinds.includes(kind)).length;
      return {
        id: generation.id,
        cycle: offCycleName ?? cycle?.name ?? "Regular",
        range:
          offCycleName !== undefined
            ? "Off-cycle"
            : from === to
              ? from
              : `${from} – ${to}`,
        summary:
          generation.kind === "off-cycle"
            ? periods[0]!.kind === "drafted"
              ? "Generated its draft"
              : periods[0]!.kind === "skipped"
                ? "Nothing generated"
                : "Nothing changed"
            : draftedSummary(
                periods.map((period) => ({
                  ...period,
                  drafted: period.kind === "drafted",
                })),
                structure.frequency,
              ),
        ran: `${generation.madeBy.name}, ${whenFormat.format(generation.madeAt)}`,
        counts: `${count("drafted")} drafted, ${count("unchanged", "kept")} unchanged, ${count("skipped")} skipped`,
        drafted: periods.flatMap((period) =>
          period.kind === "drafted"
            ? [
                `${period.label} · ${period.replaces === null ? "New" : `Replaces version ${period.replaces}`} · ${nowInWords(period.now)}`,
              ]
            : [],
        ),
        unchanged: periods.flatMap((period) =>
          period.kind === "unchanged"
            ? [`${period.label} · Matches Live`]
            : period.kind === "kept"
              ? [
                  `${period.label} · Matches its draft · ${nowInWords(period.now)}`,
                ]
              : [],
        ),
        skipped: periods.flatMap((period) =>
          period.kind === "skipped"
            ? [
                `${period.label} · ${period.reasons.map(unmadeReasonWords).join(", ")}`,
              ]
            : [],
        ),
        // Its Drafts that are Drafts still, to approve from its result.
        drafts: periods.flatMap((period) => {
          if (period.kind !== "drafted" && period.kind !== "kept") return [];
          if (period.now.state !== "draft") return [];
          const draft = reviewOf(generation, period.first);
          return draft
            ? [{ first: period.first, label: period.label, draft }]
            : [];
        }),
      };
    }),
  };
}

/**
 * The Generations tab: the Pay group's Generations, newest first, each a
 * link that opens it out as its result, or closes it again: its Drafted,
 * Unchanged and Skipped periods, Approve its n drafts… (through the
 * Schedules tab's approval, which it lands on) and View, to the grid.
 */
export default function SchedulesPayGroupGenerations({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { payGroupId, payGroupName, approves, generations } = loaderData;
  const search = useScheduleSearch();
  const base = `/schedules/${payGroupId}`;
  if (generations.length === 0) {
    return <p className="text-sm text-muted-foreground">No generations yet.</p>;
  }
  return (
    <ul aria-label="Generations" className="flex flex-col divide-y text-sm">
      {generations.map((generation) => {
        const opened = generation.id === params.generationId;
        return (
          <li
            key={generation.id}
            className={cn("flex flex-col", opened && "bg-muted/30")}
          >
            <Link
              to={{
                pathname: opened
                  ? `${base}/generations`
                  : `${base}/generations/${generation.id}`,
                search,
              }}
              aria-expanded={opened}
              className="flex flex-col px-2 py-3 hover:bg-muted/50"
            >
              <span
                data-cycle
                className="text-xs text-muted-foreground uppercase"
              >
                {generation.cycle}
              </span>
              <span className="font-medium">{generation.range}</span>
              <span>{generation.summary}</span>
              <span className="text-muted-foreground">
                {generation.ran} · {generation.counts}
              </span>
            </Link>
            {opened && (
              <section
                aria-label="Result"
                className="flex flex-col gap-3 px-2 pb-4"
              >
                {(
                  [
                    ["Drafted", generation.drafted],
                    ["Unchanged", generation.unchanged],
                    ["Skipped", generation.skipped],
                  ] as const
                )
                  .filter(([, items]) => items.length > 0)
                  .map(([heading, items]) => (
                    <section key={heading}>
                      <h3 className="text-xs font-medium text-muted-foreground uppercase">
                        {heading}
                      </h3>
                      <ul>
                        {items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </section>
                  ))}
                <span className="flex gap-2">
                  {approves && generation.drafts.length > 0 && (
                    <ApproveSchedules
                      chosen={generation.drafts}
                      payGroupName={payGroupName}
                      action={`${base}?index${search ? `&${search.slice(1)}` : ""}`}
                      trigger={`Approve its ${generation.drafts.length} ${generation.drafts.length === 1 ? "draft" : "drafts"}…`}
                    />
                  )}
                  <Button size="sm" variant="outline" asChild>
                    <Link to={{ pathname: base, search }}>View</Link>
                  </Button>
                </span>
              </section>
            )}
          </li>
        );
      })}
    </ul>
  );
}
