import { useNudges } from "@poc/nudge/react-router";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { TabBar } from "@poc/ui/components/tab-bar";
import { countryName } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";

import { TeamRequests } from "../components/team-requests";
import { TimeHeader } from "../components/time-header";
import { TimesheetExport } from "../components/timesheet-export";
import { OffTodayMark, WhosOffFolded } from "../components/whos-off";
import { approveRequestsAction } from "../data/approve-requests.server";
import { policiesDataContext } from "../data/policies.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext, type ListedWorker } from "../data/workers.server";
import {
  keepTeamSearch,
  type ListSearch,
  listSearchOfRequest,
  searchFor,
  unallocated,
  useSearch,
  yourAccounts,
} from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { fgaContext } from "../lib/fga.server";
import { notPermitted, sectionsOf } from "../lib/sections.server";
import { balanceLineText } from "../lib/balance-text";
import { addDays } from "../lib/days";
import { missingWindow } from "../lib/missing-days";
import { nowOn, todayContext } from "../lib/today.server";
import {
  nobodyElseDecides,
  requestGroupsOf,
  toDecideOf,
  waitingRequestsOf,
} from "../lib/open-requests.server";
import { waitsForUser } from "../lib/waiting-requests";
import { colourIndexes } from "../lib/type-colours";
import { fourWeeksOf, type WhosOff, whosOffOf } from "../lib/whos-off";

import type { Route } from "./+types/team";

interface AccountFilter {
  /** Whose Workers it lists, as `searchTeam` takes them: everyone's without. */
  accounts?: readonly string[] | null;
  /** What the page says it's filtered to, with the id of a single Account. */
  filtered: { id: string | null; name: string } | null;
}

/** What `account`, in the list's search, filters it to. */
async function accountFilterOf(
  account: ListSearch["account"],
  context: Route.LoaderArgs["context"],
): Promise<AccountFilter> {
  const timeData = context.get(timeDataContext);
  switch (account) {
    case "":
      return { filtered: null };
    case unallocated:
      return { accounts: null, filtered: { id: null, name: "Unallocated" } };
    case yourAccounts: {
      const managed = await timeData.managedAccounts(context.get(fgaContext));
      return {
        accounts: managed.map(({ id }) => id),
        filtered: { id: null, name: "Your Accounts" },
      };
    }
    default:
      return {
        accounts: [account],
        filtered: (await timeData.findAccount(account)) ?? null,
      };
  }
}

/** Whether `text` holds what's searched for, as Team's list of Workers asks. */
const matches = (query: string, ...texts: (string | null)[]) =>
  texts.some((text) =>
    text?.toLowerCase().includes(query.trim().toLowerCase()),
  );

export async function loader({ request, context }: Route.LoaderArgs) {
  const sections = await sectionsOf(context);
  const { team, managed, myTime } = sections;
  if (!team) notPermitted();
  const search = listSearchOfRequest(request);
  const { query, account, archived, decide, missing, page } = search;
  const today = context.get(todayContext);
  const weeks = fourWeeksOf(today);
  const timeData = context.get(timeDataContext);
  const timeOff = context.get(timeOffDataContext);
  const filtering = accountFilterOf(account, context);
  const waiting = waitingRequestsOf(context, sections);
  const listingTypes = context
    .get(policiesDataContext)
    .listTypes()
    .then((types) => colourIndexes(types.map(({ id }) => id)));
  // The requests don't show them.
  const counting = search.requests
    ? Promise.resolve<Record<string, number>>({})
    : context.get(timesheetDataContext).missingCounts(managed, {
        since: addDays(today, -missingWindow),
        own: myTime,
        now: nowOn(today),
      });
  const listWorkers = async () => {
    const [{ accounts }, { requests }] = await Promise.all([
      filtering,
      waiting,
    ]);
    const toDecide = toDecideOf(requests);
    // Only the list filtered to those with Missing days waits for the counts.
    const withMissing = missing ? await counting : undefined;
    const only = decide
      ? Object.keys(toDecide).filter((id) => !withMissing || withMissing[id])
      : withMissing && Object.keys(withMissing);
    const found = await timeData.searchTeam(query, {
      managed,
      ...(accounts !== undefined ? { accounts } : {}),
      archived,
      page,
      ...(only ? { only } : {}),
    });
    const [figures, missingCounts] = await Promise.all([
      timeOff.leaveYearFigures(
        found.workers.map(({ id }) => id),
        { today },
      ),
      counting,
    ]);
    return {
      page: found.page,
      pages: found.pages,
      size: found.size,
      total: found.total,
      missingDays: Object.values(missingCounts).reduce((a, b) => a + b, 0),
      workers: found.workers.map((worker) => {
        const balance = figures.get(worker.id)?.years[0]?.balances[0];
        return {
          ...worker,
          balance: balance && balanceLineText(balance),
          toDecide: toDecide[worker.id] ?? 0,
          missing: missingCounts[worker.id] ?? 0,
        };
      }),
    };
  };
  const listRequests = async () => {
    const [{ accounts }, { requests, onHrTeam }, colours] = await Promise.all([
      filtering,
      waiting,
      listingTypes,
    ]);
    const found = requests.filter(
      ({ worker, forHrTeam }) =>
        (accounts === undefined ||
          (accounts === null
            ? worker.accountId === null
            : accounts.includes(worker.accountId ?? ""))) &&
        (!search.hrTeam || forHrTeam) &&
        matches(query, worker.name, worker.role, worker.accountName),
    );
    const { ids: nobodyElse, unsure } = await nobodyElseDecides(context, found);
    return {
      ...(await requestGroupsOf(context, found, { nobodyElse, page, colours })),
      unsure,
      // How many the filter keeps, for whom Home counts any.
      forHrTeam:
        onHrTeam || search.hrTeam
          ? requests.filter(({ forHrTeam }) => forHrTeam).length
          : undefined,
    };
  };
  const [listed, { requests }, off, colours, { filtered }] = await Promise.all([
    search.requests ? listRequests() : listWorkers(),
    waiting,
    timeOff.offAmong(managed, weeks[0]![0]!, weeks.at(-1)!.at(-1)!, today),
    listingTypes,
    filtering,
    counting,
  ]);
  const { whosOff, offToday } = whosOffOf(off, today, colours);
  return {
    search: { ...search, page: listed.page },
    pages: listed.pages,
    size: listed.size,
    total: listed.total,
    filtered,
    today,
    waiting: requests.filter(waitsForUser).length,
    whosOff,
    requests: "groups" in listed ? listed : undefined,
    workers:
      "workers" in listed
        ? listed.workers.map((worker) => ({
            ...worker,
            offToday: offToday[worker.id],
          }))
        : undefined,
    missingDays: "workers" in listed ? listed.missingDays : 0,
  };
}

/**
 * Approves the requests ticked in Team's list, each asked of FGA afresh and
 * never by an override.
 */
export async function action({ request, context }: Route.ActionArgs) {
  return approveRequestsAction(request, context);
}

export interface TeamOutlet {
  whosOff: WhosOff;
  search: string;
}

export function meta() {
  return [{ title: "Team" }];
}

function emptyMessage({
  query,
  archived,
  decide,
  missing,
}: Pick<ListSearch, "query" | "archived" | "decide" | "missing">) {
  const workers = [
    archived ? "Archived Workers" : "Workers",
    decide && "with something to decide",
    missing && "with Missing days",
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
    const key = worker.accountId ?? unallocated;
    let group = groups.at(-1);
    if (group?.key !== key) {
      group = {
        key,
        name: worker.accountId
          ? (worker.accountName ?? "Unknown Account")
          : "Unallocated",
        workers: [],
      };
      groups.push(group);
    }
    group.workers.push(worker);
  }
  return groups;
}

/** A box that narrows the list. */
const Narrowing = ({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) => (
  <label className="flex items-center gap-2 text-sm">
    <input
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
    <span>{children}</span>
  </label>
);

/** How a link under the list that filters it looks. */
const filterLink =
  "text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

/**
 * Team's list, of its Workers or of their requests by who each waits for,
 * beside the Worker chosen, if any, split by a line. Below
 * `md` it shows one of them: the list at `/team`, a Worker's page at
 * `/team/…`.
 */
export default function Team({ loaderData }: Route.ComponentProps) {
  const {
    search: list,
    filtered,
    today,
    waiting,
    pages,
    size,
    total,
    whosOff,
    requests,
    workers,
    missingDays,
  } = loaderData;
  const { query, archived, decide, missing, page } = list;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const selected = pathname !== sectionPaths.team;
  const onSearch = useSearch();
  const narrow = (change: Partial<ListSearch>) =>
    void navigate(
      { pathname, search: searchFor({ ...list, ...change, page: 1 }) },
      { preventScrollReset: true },
    );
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
          {/* The path stays, so the selection stays open. */}
          <TabBar
            label="Team’s lists"
            tabs={[
              {
                label: "Workers",
                href:
                  pathname + searchFor({ ...list, requests: false, page: 1 }),
                current: !list.requests,
              },
              {
                label: `Requests${waiting > 0 ? ` (${waiting})` : ""}`,
                href:
                  pathname + searchFor({ ...list, requests: true, page: 1 }),
                current: list.requests,
              },
            ]}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
          <SearchInput
            label="Search Workers"
            placeholder="Name, role or Account"
            value={query}
            onSearch={onSearch}
          />
          {workers && (
            <>
              <Narrowing
                checked={decide}
                onChange={(decide) => narrow({ decide })}
              >
                Only with something to decide ({waiting})
              </Narrowing>
              <Narrowing
                checked={missing}
                onChange={(missing) => narrow({ missing })}
              >
                Only with Missing days ({missingDays})
              </Narrowing>
            </>
          )}
          {requests?.forHrTeam !== undefined && (
            <Narrowing
              checked={list.hrTeam}
              onChange={(hrTeam) => narrow({ hrTeam })}
            >
              Only Unallocated Workers’, and those only the HR team can decide (
              {requests.forHrTeam})
            </Narrowing>
          )}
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
              {filtered.id && (
                <TimesheetExport
                  of={{ account: filtered.id }}
                  today={today}
                  description="A CSV of each Stretch, and each day Not worked or Missing, of every one of the Account’s Workers you manage the time of, with any."
                />
              )}
              <Link
                to={{
                  pathname: sectionPaths.team,
                  search: searchFor({ ...list, account: "", page: 1 }),
                }}
                className={filterLink}
              >
                All Accounts
              </Link>
            </div>
          )}
          {requests && (
            <TeamRequests
              groups={requests.groups}
              unsure={requests.unsure}
              kept={kept}
              emptyMessage={
                query.trim() ? (
                  <>
                    No requests match{" "}
                    <strong className="font-semibold text-foreground">
                      {query}
                    </strong>
                    .
                  </>
                ) : list.hrTeam ? (
                  "No such requests wait for you."
                ) : (
                  "No requests to decide."
                )
              }
            />
          )}
          {!workers ? null : workers.length > 0 ? (
            <div className="flex flex-col gap-3">
              {groupsOf(workers).map((group) => (
                <div key={group.key} className="flex flex-col gap-1">
                  {group.name !== "Unknown Account" ? (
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
                                  {worker.missing} Missing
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
            size={size}
            total={total}
            href={(to) => pathname + searchFor({ ...list, page: to })}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
          {workers && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Link
                to={{
                  pathname: sectionPaths.team,
                  search: searchFor({ ...list, archived: !archived, page: 1 }),
                }}
                className={filterLink}
              >
                {archived ? "Hide Archived" : "Show Archived"}
              </Link>
            </div>
          )}
        </section>
        <section
          aria-label="Selected Worker"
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
