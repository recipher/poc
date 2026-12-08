import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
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
import { Fragment, useEffect, useRef } from "react";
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
import { countsText, reasonText, syncSearch } from "../lib/sync";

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

  return (
    <section
      aria-labelledby="sync-heading"
      className={cn("min-w-0 flex-1 flex-col gap-4", columnClasses(2, depth))}
    >
      <BackLink
        to={{ pathname: "/", search }}
        label="All countries"
        className={backClasses(2, depth)}
      />
      <h2 id="sync-heading" className="text-2xl font-semibold">
        Sync
      </h2>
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
          {running.year}&apos;s Sync is running; you can start another once it
          finishes.
        </p>
      )}
      {running && <RunningCard run={running} search={search} />}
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
          <CheckCircleIcon aria-hidden data-icon="inline-start" />
          Synced
        </Badge>
      );
    case "finished-with-failures":
      return (
        <Badge variant="outline">
          <ExclamationTriangleIcon aria-hidden data-icon="inline-start" />
          Finished with failures
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive">
          <XCircleIcon aria-hidden data-icon="inline-start" />
          Failed
        </Badge>
      );
    case null:
      return (
        <Badge variant="outline">
          <ArrowPathIcon aria-hidden data-icon="inline-start" />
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
          <TableHead className="text-right">Added</TableHead>
          <TableHead className="text-right">Updated</TableHead>
          <TableHead className="text-right">Dropped</TableHead>
          <TableHead className="text-right">Kept</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {synced.map(({ year, latest, lastSynced }) => (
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
              <TableCell className="text-right">{latest.added}</TableCell>
              <TableCell className="text-right">{latest.updated}</TableCell>
              <TableCell className="text-right">{latest.dropped}</TableCell>
              <TableCell className="text-right">{latest.kept}</TableCell>
            </TableRow>
            {year === open && (
              <TableRow>
                <TableCell colSpan={8} className="whitespace-normal">
                  <OpenRow run={latest} search={search} />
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
 * What a year's latest run did: a running one's progress and counts so far,
 * a failed one's reason and how far it got, or a finished one's counts,
 * then its failed Countries.
 */
function OpenRow({ run, search }: { run: SyncRun; search: string }) {
  return (
    <div
      role="region"
      aria-label={`${run.year}'s latest Sync`}
      className="flex flex-col gap-2 py-2"
    >
      {run.outcome === null ? (
        <p className="text-sm">
          It&apos;s still running: {run.countriesDone} of {run.countriesTotal}{" "}
          Countries done so far, {countsText(run)}.
        </p>
      ) : run.outcome === "failed" ? (
        <p className="text-sm">
          {run.reason && reasonText(run.reason)} It stopped after{" "}
          {run.countriesDone} of {run.countriesTotal} Countries.
        </p>
      ) : (
        <p className="text-sm">{countsText(run)}</p>
      )}
      <FailedCountries
        failures={run.failures}
        year={run.year}
        search={search}
      />
    </div>
  );
}

/**
 * The run going now: its year, who started it and when, how many of the
 * Countries it's done, its counts and failed Countries so far. A stuck one
 * says starting another fails it.
 */
function RunningCard({
  run,
  search,
}: {
  run: NonNullable<SyncPage["running"]>;
  search: string;
}) {
  return (
    <section
      aria-label="Running Sync"
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <h3 className="text-lg font-semibold">{run.year}</h3>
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
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full bg-primary transition-[width]"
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
