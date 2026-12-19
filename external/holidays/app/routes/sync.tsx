import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  data,
  Form,
  Link,
  useNavigate,
  useNavigation,
  useRevalidator,
} from "react-router";

import { BackLink } from "../components/back-link";
import { FailedCountries, StartedBy, When } from "../components/sync-run";
import { holidaysDataContext } from "../data/holidays.server";
import type { SyncedYear, SyncPage, SyncRun } from "../data/syncs.server";
import { backClasses, columnClasses, useDepth } from "../lib/columns";
import { currentYear } from "../lib/country";
import { useListSearch } from "../lib/search";
import { toastUnexpectedFailure } from "../lib/submission-toast";
import { countsText, holidaysText, reasonText, syncSearch } from "../lib/sync";

import type { Route } from "./+types/sync";

/** A year as the Sync page's URL and form give it: four digits. */
function yearOf(value: FormDataEntryValue | null) {
  return typeof value === "string" && /^\d{4}$/.test(value)
    ? Number(value)
    : undefined;
}

/**
 * The Sync page's view, for the year `?year=` names (four digits), or the
 * current year: the years to pick from (last year, this year, the next
 * two, every year with a Sync or Holidays, and the year picked), the
 * running Sync and each year's latest run.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const now = currentYear();
  const year = yearOf(new URL(request.url).searchParams.get("year")) ?? now;
  const page = await context.get(holidaysDataContext).syncPage();
  return {
    ...page,
    year,
    years: [
      ...new Set([...page.years, now - 1, now, now + 1, now + 2, year]),
    ].sort((a, b) => a - b),
  };
}

/**
 * Starts a Sync of the form's `year`, by the User. `started` is false when
 * another run is still going, as only one may run at a time.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const year = yearOf((await request.formData()).get("year"));
  if (year === undefined) throw data(null, { status: 400 });
  const id = await context.get(holidaysDataContext).startSync(year);
  return { started: id !== undefined };
}

/**
 * Says whether the Sync started, in a toast: "2027's Sync started", or "A
 * Sync is already running", when another started since the page loaded,
 * which the page then shows as it reloads. An unexpected failure keeps the
 * page as it was, with an error toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const year = (await request.clone().formData()).get("year");
  const result = await toastUnexpectedFailure(
    () => serverAction(),
    `Couldn't start ${year}'s Sync`,
  );
  if ("started" in result) {
    if (result.started) toastSuccess(`${year}'s Sync started`);
    else toastError("A Sync is already running");
  }
  return result;
}

export function meta() {
  return [{ title: "Sync · Holidays" }];
}

/**
 * The Sync page, in place of the second and third columns: the year select
 * and Sync, and the running run, if any. Its ← to the Countries shows while
 * they're hidden.
 */
export default function Sync({ loaderData }: Route.ComponentProps) {
  const { year, years, running, synced } = loaderData;
  const depth = useDepth();
  const search = useListSearch();
  const navigate = useNavigate();
  const submitting = useNavigation().state === "submitting";
  // A stuck run doesn't hold Sync back: starting one marks it failed.
  const blocked = running && !running.stuck;
  // Watches it work, until it has an outcome.
  useRevalidateEvery(blocked ? 2000 : undefined);
  const watched = useWatchedRun(running, synced);
  const [closed, setClosed] = useState<string>();

  return (
    <section
      aria-labelledby="sync-heading"
      className={cn(
        "min-w-0 flex-1 flex-col gap-4 py-6",
        columnClasses(2, depth),
      )}
    >
      <div className="flex items-start gap-1">
        <BackLink
          to={{ pathname: "/", search }}
          label="All countries"
          className={backClasses(2, depth)}
        />
        <h2 id="sync-heading" className="text-2xl leading-9 font-semibold">
          Synchronize Holidays
        </h2>
      </div>
      <Form method="post" className="flex flex-wrap items-center gap-3">
        <Select
          value={String(year)}
          onValueChange={(picked) =>
            void navigate({
              pathname: "/sync",
              search: syncSearch(search, Number(picked)),
            })
          }
        >
          <SelectTrigger aria-label="Year" className="w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((offered) => (
              <SelectItem key={offered} value={String(offered)}>
                {offered}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <input type="hidden" name="year" value={year} />
        <Button type="submit" size="sm" disabled={blocked || submitting}>
          <ArrowPathIcon aria-hidden className="size-4" />
          Sync
        </Button>
      </Form>
      {blocked && (
        <p className="text-sm text-muted-foreground">
          {running.year}’s Sync is running; you can start another once it
          finishes.
        </p>
      )}
      {watched && watched.id !== closed && (
        <RunCard
          run={watched}
          search={search}
          onClose={() => setClosed(watched.id)}
        />
      )}
      {synced.length > 0 && (
        <YearsTable synced={synced} open={year} search={search} />
      )}
      {!synced.some((each) => each.year === year) && (
        <p className="text-sm text-muted-foreground">
          {year} has never been Synced.
        </p>
      )}
    </section>
  );
}

/**
 * The run the card shows: the one going now, or, once it ends, the one the
 * page watched going, from its year's latest, so its bar shows how it ended.
 * A page opened with no run going shows none.
 */
function useWatchedRun(
  running: SyncPage["running"],
  synced: SyncedYear[],
): WatchedRun | undefined {
  const [watchedId, setWatchedId] = useState(running?.id);
  if (running && running.id !== watchedId) setWatchedId(running.id);
  if (running) return running;
  const ended = synced.find((each) => each.latest.id === watchedId)?.latest;
  return ended && { ...ended, stuck: false };
}

/**
 * Reloads the page's data every `ms` milliseconds, unless it's already
 * reloading or the tab is hidden, while `ms` is given. The root reloads it
 * when the tab is looked at again.
 */
function useRevalidateEvery(ms: number | undefined) {
  const revalidator = useRevalidator();
  const current = useRef(revalidator);
  useEffect(() => {
    current.current = revalidator;
  });
  useEffect(() => {
    if (ms === undefined) return;
    const timer = setInterval(() => {
      const { state, revalidate } = current.current;
      if (document.visibilityState === "visible" && state === "idle") {
        void revalidate();
      }
    }, ms);
    return () => clearInterval(timer);
  }, [ms]);
}

/** A run's outcome, as its year's badge says it. */
function OutcomeBadge({ outcome }: { outcome: SyncRun["outcome"] }) {
  switch (outcome) {
    case "finished":
      return (
        <Badge variant="secondary">
          <CheckCircleIcon
            aria-hidden
            data-icon="inline-start"
            className={runStates.finished.icon}
          />
          Synced
        </Badge>
      );
    case "finished-with-failures":
      return (
        <Badge variant="outline">
          <ExclamationTriangleIcon
            aria-hidden
            data-icon="inline-start"
            className={runStates.finished.icon}
          />
          Finished with failures
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive">
          <XCircleIcon
            aria-hidden
            data-icon="inline-start"
            className={runStates.failed.icon}
          />
          Failed
        </Badge>
      );
    case null:
      return (
        <Badge variant="outline">
          <ArrowPathIcon
            aria-hidden
            data-icon="inline-start"
            className={runStates.running.icon}
          />
          Running
        </Badge>
      );
  }
}

/**
 * Each year's latest run, the newest year first: its outcome, when it
 * started, who started it and its four counts, and, when it failed, when
 * the year was last Synced. The `open` year's row opens below it, with
 * what its run did.
 */
function YearsTable({
  synced,
  open,
  search,
}: {
  synced: SyncedYear[];
  open: number;
  search: string;
}) {
  return (
    <Table aria-label="Years">
      <TableHeader>
        <TableRow>
          <TableHead>Year</TableHead>
          <TableHead>Outcome</TableHead>
          <TableHead>Started</TableHead>
          <TableHead>By</TableHead>
          <TableHead className="text-right">Holidays</TableHead>
          <TableHead className="text-right">Added</TableHead>
          <TableHead className="text-right">Updated</TableHead>
          <TableHead className="text-right">Dropped</TableHead>
          <TableHead className="text-right">Kept</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {synced.map(({ year, latest, lastSynced, holidays }) => (
          <Fragment key={year}>
            <TableRow data-state={year === open ? "selected" : undefined}>
              <TableHead scope="row">
                <Link
                  to={{ pathname: "/sync", search: syncSearch(search, year) }}
                  aria-current={year === open ? "true" : undefined}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {year}
                </Link>
              </TableHead>
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  <OutcomeBadge outcome={latest.outcome} />
                  {latest.outcome === "failed" && (
                    <span className="text-xs text-muted-foreground">
                      {lastSynced ? (
                        <>
                          Last Synced <When at={lastSynced} />
                        </>
                      ) : (
                        "Never fully Synced"
                      )}
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell>
                <When at={latest.startedAt} />
              </TableCell>
              <TableCell>{latest.startedBy.name}</TableCell>
              <TableCell className="text-right">{holidays}</TableCell>
              <TableCell className="text-right">{latest.added}</TableCell>
              <TableCell className="text-right">{latest.updated}</TableCell>
              <TableCell className="text-right">{latest.dropped}</TableCell>
              <TableCell className="text-right">{latest.kept}</TableCell>
            </TableRow>
            {year === open && (
              <TableRow>
                <TableCell colSpan={9} className="whitespace-normal">
                  <OpenRow run={latest} holidays={holidays} search={search} />
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

/**
 * What a year's latest run did, after how many Holidays the year has in use:
 * a running one's progress and counts so far, a failed one's reason and how
 * far it got, or a finished one's counts, then its failed Countries.
 */
function OpenRow({
  run,
  holidays,
  search,
}: {
  run: SyncRun;
  holidays: number;
  search: string;
}) {
  return (
    <div
      role="region"
      aria-label={`${run.year}'s latest Sync`}
      className="flex flex-col gap-2 py-2"
    >
      {run.outcome === null ? (
        <p className="text-sm">
          {holidaysText(run.year, holidays)} It’s still running:{" "}
          {run.countriesDone} of {run.countriesTotal} Countries done so far,{" "}
          {countsText(run)}.
        </p>
      ) : run.outcome === "failed" ? (
        <p className="text-sm">
          {holidaysText(run.year, holidays)}{" "}
          {run.reason && reasonText(run.reason)} It stopped after{" "}
          {run.countriesDone} of {run.countriesTotal} Countries.
        </p>
      ) : (
        <p className="text-sm">
          {holidaysText(run.year, holidays)} {countsText(run)}
        </p>
      )}
      <FailedCountries
        failures={run.failures}
        year={run.year}
        search={search}
      />
    </div>
  );
}

/** A run the card shows, and whether it's stuck. */
type WatchedRun = SyncRun & { stuck: boolean };

/** How a run looks, by how it stands: its card's label, its bar, and its badge's icon, in the toasts' icons' colours. */
const runStates = {
  running: {
    label: "Running Sync",
    bar: "bg-amber-600 dark:bg-amber-500",
    icon: "text-amber-600 dark:text-amber-500",
  },
  finished: {
    label: "Finished Sync",
    bar: "bg-green-600 dark:bg-green-500",
    icon: "text-green-600 dark:text-green-500",
  },
  failed: {
    label: "Failed Sync",
    bar: "bg-destructive",
    icon: "text-destructive",
  },
} as const;

/** How a run stands: going, finished (with or without failed Countries), or failed. */
function runState(run: SyncRun): keyof typeof runStates {
  if (run.outcome === null) return "running";
  return run.outcome === "failed" ? "failed" : "finished";
}

/**
 * The run going now, or the one the page watched until it ended: its year,
 * who started it and when, how many of the Countries it's done, its counts
 * and failed Countries. Its bar is amber while it runs, then green when it
 * finishes or red when it fails, as the toasts' icons are. A stuck one says
 * starting another fails it. Its × closes it once the run has ended.
 */
function RunCard({
  run,
  search,
  onClose,
}: {
  run: WatchedRun;
  search: string;
  onClose: () => void;
}) {
  const state = runState(run);
  return (
    <section
      aria-label={runStates[state].label}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{run.year}</h3>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          disabled={state === "running"}
          onClick={onClose}
        >
          <XMarkIcon aria-hidden className="size-4" />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        <StartedBy by={run.startedBy} at={run.startedAt} />
      </p>
      {run.stuck && (
        <p className="text-sm">
          It seems to have stopped responding: starting a Sync marks it failed.
        </p>
      )}
      <div
        role="progressbar"
        aria-label="Countries done"
        aria-valuemin={0}
        aria-valuemax={run.countriesTotal}
        aria-valuenow={run.countriesDone}
        data-state={state}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full transition-[width,background-color]",
            runStates[state].bar,
          )}
          style={{
            width: `${(100 * run.countriesDone) / Math.max(run.countriesTotal, 1)}%`,
          }}
        />
      </div>
      <p className="text-sm">
        {run.countriesDone} of {run.countriesTotal} Countries
      </p>
      <p className="text-sm text-muted-foreground">{countsText(run)}</p>
      <FailedCountries
        failures={run.failures}
        year={run.year}
        search={search}
      />
    </section>
  );
}
