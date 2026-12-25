import { useNudges } from "@poc/nudge/react-router";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { countryName } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";

import { TimeHeader } from "../components/time-header";
import { TimesheetExport } from "../components/timesheet-export";
import { OffTodayMark, WhosOffFolded } from "../components/whos-off";
import { policiesDataContext } from "../data/policies.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext, type ListedWorker } from "../data/workers.server";
import {
  keepTeamSearch,
  type ListSearch,
  listSearchOfRequest,
  searchFor,
  useSearch,
} from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { notPermitted, sectionsOf } from "../lib/sections.server";
import { balanceLineText } from "../lib/balance-text";
import { addDays } from "../lib/days";
import { nowOn, todayContext } from "../lib/today.server";
import { colourIndexes } from "../lib/type-colours";
import { fourWeeksOf, type WhosOff, whosOffOf } from "../lib/whos-off";

import type { Route } from "./+types/team";

/**
 * Team, for a User who may manage another Worker's time, or an
 * Administrator: anyone else is Not permitted. Its list is the Workers
 * whose time the User may manage (`can_manage_time`'s list, their own
 * included), from Time's Copy, searched and paged, each with how many
 * requests they have to decide; an Administrator's is every Worker. With
 * `decide`, only those with something to decide. How many there are to
 * decide is across them all, whatever the search; the User's own Worker's
 * aren't theirs to decide, so aren't counted. Each Worker, Archived or
 * not, comes with their Missing days in the last 4 weeks
 * (`missingWindow`), and `missing` is how many there are across every
 * Worker the User manages, whatever the search, never their own Worker's;
 * with `missing`, only the Workers with any. Each comes with what's left of
 * the first Type on their Balance cards in the Leave year today falls in, in
 * words (`balance`), if they have one, as Workers' Leave years differ (ADR
 * 0104). Who's off, each Worker "Off today" and who's off from last week to
 * the week after next, is worked out across every Worker in use the User
 * manages, not only the page shown. With `account`, only that Account's
 * Workers, and `account` the Account, if the Copy holds it, whose
 * Timesheets the list offers to export.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const { team, managed, myTime } = await sectionsOf(context);
  if (!team) notPermitted();
  const { query, account, archived, decide, missing, page } =
    listSearchOfRequest(request);
  const today = context.get(todayContext);
  const weeks = fourWeeksOf(today);
  const counting = context.get(timesheetDataContext).missingCounts(managed, {
    since: addDays(today, -missingWindow),
    own: myTime,
    now: nowOn(today),
  });
  const timeData = context.get(timeDataContext);
  const timeOff = context.get(timeOffDataContext);
  // Only the list filtered to those with Missing days waits for the counts.
  const listing = async () => {
    const found = await timeData.searchTeam(query, {
      managed,
      ...(account ? { account } : {}),
      archived,
      decide,
      own: myTime,
      page,
      ...(missing ? { only: Object.keys(await counting) } : {}),
    });
    const balances = await timeOff.firstBalances(
      found.workers.map(({ id }) => id),
      today,
    );
    return {
      ...found,
      workers: found.workers.map((worker) => {
        const balance = balances.get(worker.id);
        return { ...worker, balance: balance && balanceLineText(balance) };
      }),
    };
  };
  const [missingCounts, listed, off, types, filtered] = await Promise.all([
    counting,
    listing(),
    timeOff.offAmong(managed, weeks[0]![0]!, weeks.at(-1)!.at(-1)!, today),
    context.get(policiesDataContext).listTypes(),
    account ? timeData.findAccount(account) : undefined,
  ]);
  const { whosOff, offToday } = whosOffOf(
    off,
    today,
    colourIndexes(types.map(({ id }) => id)),
  );
  return {
    query,
    account,
    filtered: filtered ?? null,
    today,
    archived,
    decide,
    missing,
    ...listed,
    workers: listed.workers.map((worker) => ({
      ...worker,
      offToday: offToday[worker.id],
      missing: missingCounts[worker.id] ?? 0,
    })),
    missingDays: Object.values(missingCounts).reduce((a, b) => a + b, 0),
    whosOff,
  };
}

/** How many days back Team's list counts Missing days: the last 4 weeks. */
const missingWindow = 28;

/** What Team gives the page beside its list: who's off, and its query. */
export interface TeamOutlet {
  whosOff: WhosOff;
  search: string;
}

export function meta() {
  return [{ title: "Team" }];
}

/** What the list says when it lists nothing. */
function emptyMessage({
  query,
  archived,
  decide,
  missing,
}: Pick<ListSearch, "query" | "archived" | "decide" | "missing">) {
  const workers = [
    archived ? "archived workers" : "workers",
    decide && "with something to decide",
    missing && "with missing days",
  ]
    .filter(Boolean)
    .join(" ");
  return query.trim() ? (
    <>
      No {workers} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${workers}.`
  );
}

/** A run of the page's Workers of one Account, or of none. */
interface Group<Worker extends ListedWorker> {
  key: string;
  name: string;
  workers: Worker[];
}

/**
 * The page's Workers in runs of one Account each, named for it: "Unknown
 * account" when the Copy doesn't hold it yet, "Unallocated" for none. A
 * page that continues an Account's run starts with its heading again.
 */
function groupsOf<Worker extends ListedWorker>(workers: readonly Worker[]) {
  const groups: Group<Worker>[] = [];
  for (const worker of workers) {
    const key = worker.accountId ?? "";
    let group = groups.at(-1);
    if (group?.key !== key) {
      group = {
        key,
        name: worker.accountId
          ? (worker.accountName ?? "Unknown account")
          : "Unallocated",
        workers: [],
      };
      groups.push(group);
    }
    group.workers.push(worker);
  }
  return groups;
}

/** How a link under the list that filters it looks. */
const filterLink =
  "text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

/**
 * Team's list beside the Worker chosen, if any, split by a line. Below
 * `md` it shows one of them: the list at `/team`, a Worker's page at
 * `/team/…`.
 */
export default function Team({ loaderData }: Route.ComponentProps) {
  const {
    query,
    account,
    filtered,
    today,
    archived,
    decide,
    missing,
    workers,
    waiting,
    missingDays,
    page,
    pages,
    whosOff,
  } = loaderData;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const selected = pathname !== sectionPaths.team;
  const onSearch = useSearch();
  const list: ListSearch = { query, account, archived, decide, missing, page };
  const kept = keepTeamSearch(search);
  // Any Worker's Time off may move how many there are to decide, who's
  // off and who's missing days, as may any Timesheet day saved, so the
  // list hears every Worker's Nudge (ADR 0068). Revalidating reruns the
  // Worker's page beside it too.
  useNudges({ kinds: ["worker"] });

  return (
    <>
      <TimeHeader />
      {/* The columns start at the line, the list's divider running from it down. */}
      <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row md:py-0">
        {!selected && (
          <WhosOffFolded
            whosOff={whosOff}
            search={kept}
            className="md:hidden"
          />
        )}
        <section
          aria-label="Team"
          className={cn(
            "flex flex-col gap-4 md:flex md:w-list-column md:shrink-0 md:border-r md:py-6 md:pr-6",
            selected && "hidden",
          )}
        >
          <SearchInput
            label="Search workers"
            placeholder="Name, role or account"
            value={query}
            onSearch={onSearch}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={decide}
              onChange={(event) =>
                void navigate(
                  {
                    pathname,
                    search: searchFor({
                      ...list,
                      decide: event.target.checked,
                      page: 1,
                    }),
                  },
                  { preventScrollReset: true },
                )
              }
            />
            Only with something to decide ({waiting})
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={missing}
              onChange={(event) =>
                void navigate(
                  {
                    pathname,
                    search: searchFor({
                      ...list,
                      missing: event.target.checked,
                      page: 1,
                    }),
                  },
                  { preventScrollReset: true },
                )
              }
            />
            Only with missing days ({missingDays})
          </label>
          {filtered && (
            <div
              role="group"
              aria-labelledby="team-account"
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border px-3 py-2"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  id="team-account"
                  className="text-xs text-muted-foreground"
                >
                  Account
                </span>
                <span className="truncate font-semibold">{filtered.name}</span>
              </span>
              <TimesheetExport
                of={{ account: filtered.id }}
                today={today}
                description="A CSV of each Stretch, and each day Not worked or Missing, of every one of the Account's Workers with any."
              />
              <Link
                to={{
                  pathname: sectionPaths.team,
                  search: searchFor({ ...list, account: "", page: 1 }),
                }}
                className={filterLink}
              >
                All accounts
              </Link>
            </div>
          )}
          {workers.length > 0 ? (
            <div className="flex flex-col gap-3">
              {groupsOf(workers).map((group) => (
                <div key={group.key} className="flex flex-col gap-1">
                  {group.key && group.name !== "Unknown account" ? (
                    <Link
                      to={{
                        pathname: sectionPaths.team,
                        search: searchFor({
                          ...list,
                          account: group.key,
                          page: 1,
                        }),
                      }}
                      aria-label={`Only ${group.name}`}
                      className="self-start px-3 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {group.name}
                    </Link>
                  ) : (
                    <span className="px-3 text-xs font-medium text-muted-foreground">
                      {group.name}
                    </span>
                  )}
                  <ul aria-label={group.name} className="flex flex-col gap-1">
                    {group.workers.map((worker) => (
                      <li key={worker.id}>
                        <NavLink
                          to={{ pathname: `/team/${worker.id}`, search: kept }}
                          className={({ isActive }) =>
                            cn(
                              "flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted",
                              isActive && "bg-muted",
                            )
                          }
                        >
                          <Flag
                            country={worker.country}
                            className="h-4 w-auto shrink-0"
                          />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="flex items-center gap-3">
                              <span className="flex min-w-0 flex-1 flex-col">
                                <span className="truncate font-medium">
                                  {worker.name}
                                </span>
                                <span className="truncate text-sm text-muted-foreground">
                                  {worker.role} · {countryName(worker.country)}
                                </span>
                              </span>
                              {worker.offToday && (
                                <OffTodayMark off={worker.offToday} />
                              )}
                              {worker.toDecide > 0 && (
                                <span className="shrink-0 rounded-full bg-amber-500 px-1.5 text-xs text-white">
                                  {worker.toDecide} to decide
                                </span>
                              )}
                              {worker.missing > 0 && (
                                <span className="shrink-0 rounded-full bg-rose-600 px-1.5 text-xs text-white">
                                  {worker.missing} missing
                                </span>
                              )}
                            </span>
                            {/* Under the marks, so none cuts its date off. */}
                            {worker.balance && (
                              <span className="text-xs text-muted-foreground">
                                {worker.balance}
                              </span>
                            )}
                          </span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {emptyMessage(list)}
            </p>
          )}
          {/* Previous and Next keep the path, so the selection stays open. */}
          <Pager
            page={page}
            pages={pages}
            href={(to) => pathname + searchFor({ ...list, page: to })}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link
              to={{
                pathname: sectionPaths.team,
                search: searchFor({ ...list, archived: !archived, page: 1 }),
              }}
              className={filterLink}
            >
              {archived ? "Hide archived" : "Show archived"}
            </Link>
          </div>
        </section>
        <section
          aria-label="Selected worker"
          className={cn(
            "min-w-0 flex-1 md:block md:py-6",
            !selected && "hidden",
          )}
        >
          <Outlet context={{ whosOff, search: kept } satisfies TeamOutlet} />
        </section>
      </main>
    </>
  );
}
