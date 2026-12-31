import { useEffect, useRef } from "react";
import { data, useFetcher, useLocation } from "react-router";

import { NotFoundBesideList } from "../components/beside-list";
import { BulkGenerationProgress } from "../components/bulk-generation-progress";
import { BulkGenerationResults } from "../components/bulk-generation-results";
import { BulkGenerationScope } from "../components/bulk-generation-scope";
import { BulkGenerationStopped } from "../components/bulk-generation-stopped";
import { BulkGenerationTotals } from "../components/bulk-generation-totals";
import { BackToSchedules } from "../components/schedule-pay-group-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import { requireAdministrator } from "../lib/fga.server";
import { bulkGenerationResultsOf } from "../lib/schedules/bulk-generation-results";

import type { Route } from "./+types/schedules-bulk-generation";

export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const bulkGeneration = await entities.findBulkGeneration(
    params.bulkGenerationId,
  );
  if (!bulkGeneration) throw data(null, { status: 404 });
  return {
    bulkGeneration,
    // Left out while it runs, as the page asks every 2 s.
    results:
      bulkGeneration.state === "running"
        ? null
        : bulkGenerationResultsOf(
            await entities.listBulkGenerationCycles(bulkGeneration.id),
          ),
  };
}

export function meta() {
  return [{ title: "Bulk generation" }];
}

export default function SchedulesBulkGeneration({
  loaderData,
  params,
}: Route.ComponentProps) {
  // Its own loader alone, through a fetcher: revalidating would also reload
  // the Schedules list beside it, which works out every Draft it counts.
  const refreshed = useFetcher<typeof loader>({ key: params.bulkGenerationId });
  const { bulkGeneration, results } = refreshed.data ?? loaderData;
  const { state } = bulkGeneration;
  useRefreshEvery(refreshed, state === "running" ? 2000 : undefined);

  return (
    <article
      aria-labelledby="bulk-generation-heading"
      className="flex max-w-xl flex-col gap-6"
    >
      <header className="flex items-start gap-1">
        <BackToSchedules />
        <h2
          id="bulk-generation-heading"
          className="text-xl leading-9 font-semibold"
        >
          Bulk generation
        </h2>
      </header>
      <BulkGenerationScope bulkGeneration={bulkGeneration} />
      <BulkGenerationProgress bulkGeneration={bulkGeneration} />
      {state === "stopped" && (
        <BulkGenerationStopped bulkGeneration={bulkGeneration} />
      )}
      {results && (
        <>
          <BulkGenerationTotals totals={results.totals} />
          <BulkGenerationResults results={results} />
        </>
      )}
    </article>
  );
}

/**
 * Has `fetcher` load the page it's on every `ms` milliseconds, unless it's
 * still loading or the tab is hidden, while `ms` is given.
 */
function useRefreshEvery(
  fetcher: { state: string; load(href: string): Promise<void> },
  ms: number | undefined,
) {
  const { pathname } = useLocation();
  const current = useRef(fetcher);
  useEffect(() => {
    current.current = fetcher;
  });
  useEffect(() => {
    if (ms === undefined) return;
    const timer = setInterval(() => {
      const { state, load } = current.current;
      if (document.visibilityState === "visible" && state === "idle") {
        void load(pathname);
      }
    }, ms);
    return () => clearInterval(timer);
  }, [ms, pathname]);
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToSchedules />}
      heading="Bulk generation not found"
      hint="Pick a pay group from the list."
    />
  );
}
