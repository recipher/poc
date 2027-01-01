import {
  ClipboardDocumentCheckIcon,
  UsersIcon,
} from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Badge } from "@poc/ui/components/badge";
import { countryName } from "@poc/ui/lib/countries";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { cleared, inUse } from "@poc/ui/patterns/filters";
import { ListAndDetail } from "@poc/ui/patterns/list-and-detail";
import type { ListGroup } from "@poc/ui/patterns/list-and-detail";
import { toastSubmission, useAddressFilters } from "@poc/ui/react-router";
import {
  Link,
  Outlet,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router";

import { useTeamRequests } from "../components/team-requests";
import { TeamViews } from "../components/team-views";
import { TimeHeader } from "../components/time-header";
import { TimesheetExport } from "../components/timesheet-export";
import { OffTodayLine, WhosOffByWeek } from "../components/whos-off";
import { approveRequestsAction } from "../data/approve-requests.server";
import { policiesDataContext } from "../data/policies.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timesheetDataContext } from "../data/timesheet.server";
import {
  timeDataContext,
  type ListedWorker,
  type NamedAccount,
} from "../data/workers.server";
import {
  keepTeamSearch,
  type ListSearch,
  listSearchOf,
  listSearchOfRequest,
  searchFor,
  unallocated,
  yourAccounts,
} from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { fgaContext } from "../lib/fga.server";
import { notPermitted, sectionsOf } from "../lib/sections.server";
import { balanceLineText } from "../lib/balance-text";
import { addDays } from "../lib/days";
import { missingWindow } from "../lib/missing-days";
import { requestNoun, workerNoun } from "../lib/nouns";
import { nowOn, todayContext } from "../lib/today.server";
import {
  nobodyElseDecides,
  requestGroupsOf,
  toDecideOf,
  waitingRequestsOf,
} from "../lib/open-requests.server";
import {
  requestFilters,
  teamFilterValues,
  workerFilters,
} from "../lib/team-filters";
import { approvedToasts } from "../lib/time-off-toasts";
import { waitsForUser } from "../lib/waiting-requests";
import { fourWeeksOf, type WhosOff, whosOffOf } from "../lib/whos-off";

import type { Route } from "./+types/team";

interface AccountFilter {
  /** Whose Workers it lists, as `searchTeam` takes them: everyone's without. */
  accounts?: readonly string[] | null;
  /** The one Account it's filtered to, if Time holds it. */
  filtered: NamedAccount | null;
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
      return { accounts: null, filtered: null };
    case yourAccounts: {
      const managed = await timeData.managedAccounts(context.get(fgaContext));
      return { accounts: managed.map(({ id }) => id), filtered: null };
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
  const readingColours = context.get(policiesDataContext).typeColours();
  // The requests don't show them.
  const showsRequests = search.view === "requests";
  const counting = showsRequests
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
      readingColours,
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
  const [listed, { requests }, off, colours, { filtered }, accounts] =
    await Promise.all([
      showsRequests ? listRequests() : listWorkers(),
      waiting,
      timeOff.offAmong(managed, weeks[0]![0]!, weeks.at(-1)!.at(-1)!, today),
      readingColours,
      filtering,
      timeData.teamAccounts(managed, account),
      counting,
    ]);
  const { whosOff, offToday } = whosOffOf(off, today, colours);
  return {
    search: { ...search, page: listed.page },
    pages: listed.pages,
    size: listed.size,
    total: listed.total,
    filtered,
    accounts,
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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(
    serverAction,
    request,
    approvedToasts,
    // What's undecided is said above the list.
    (answer) => "ok" in answer && !answer.undecided?.length,
  );
}

export interface TeamOutlet {
  whosOff: WhosOff;
  search: string;
}

export function meta() {
  return [{ title: "Team" }];
}

/** What an address asks the list for, to tell one list from another. */
const listed = (search: string) => {
  const { view, ...asked } = listSearchOf(search);
  return JSON.stringify([view === "requests", asked]);
};

/**
 * The heading over a Worker's Account, which narrows the list to it: "Unknown
 * Account" when the Copy doesn't hold it yet, and "Unallocated" for none.
 */
function groupOf(
  { accountId, accountName }: ListedWorker,
  list: ListSearch,
): ListGroup {
  const account = accountId ?? unallocated;
  const name = accountId ? (accountName ?? "Unknown Account") : "Unallocated";
  return {
    name,
    ...((accountId === null || accountName) && list.account !== account
      ? {
          href: sectionPaths.team + searchFor({ ...list, account, page: 1 }),
          linkLabel: `Only ${name}`,
        }
      : {}),
  };
}

/**
 * Team's list, of its Workers or of their requests by who each waits for,
 * beside the Worker chosen, or who's off until one is. Below `md` it shows one of
 * them: the list, or who's off in its place, at `/team`, a Worker's page at
 * `/team/…`.
 */
export default function Team({ loaderData }: Route.ComponentProps) {
  const {
    search: list,
    filtered,
    accounts,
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
  const { pathname, search: current } = useLocation();
  const { workerId } = useParams();
  const [params] = useSearchParams();
  const address = useAddressFilters();
  // Ahead of the rows while they load, which `list` says.
  const asked = listSearchOf(address.search);
  const loading = listed(address.search) !== listed(current);
  const kept = keepTeamSearch(address.search);
  // Any Worker's Time off may move how many there are to decide, who's
  // off and who's missing days, as may any Timesheet day saved, so the
  // list hears every Worker's Nudge (ADR 0068). Revalidating reruns the
  // Worker's page beside it too.
  useNudges({ kinds: ["worker"] });
  const requested = useTeamRequests(requests, kept);

  const noun = requests ? requestNoun : workerNoun;
  const offered = requests
    ? requestFilters(
        accounts,
        asked.account || list.account,
        requests.forHrTeam,
      )
    : workerFilters(accounts, asked.account || list.account, {
        waiting,
        missingDays,
      });
  const used = inUse(offered, teamFilterValues(list));

  return (
    <>
      <TimeHeader />
      <ListAndDetail
        noun={noun}
        label="Team"
        shows={workerId ? "record" : "list"}
        selected={requests ? (params.get("timeoff") ?? undefined) : workerId}
        backHref={sectionPaths.team + kept}
        views={
          <TeamViews
            current={asked.view}
            // The path stays, so what's open stays open.
            hrefOf={(view) => pathname + searchFor({ ...asked, view, page: 1 })}
            waiting={waiting}
            offToday={whosOff.offToday}
          />
        }
        phoneView={
          asked.view === "off"
            ? {
                name: "Who’s off",
                content: <WhosOffByWeek whosOff={whosOff} search={kept} />,
              }
            : undefined
        }
        search={{
          query: asked.query,
          onSearch: (typed) => address.change({ q: typed.trim() }),
          placeholder: "Name, role or Account",
        }}
        {...(offered.length > 0 && {
          filters: {
            offered,
            values: teamFilterValues(asked),
            onChange: address.change,
          },
        })}
        notice={
          <>
            {filtered && (
              <div className="flex items-center justify-between gap-3 border-b px-6 py-2 text-sm">
                <span className="min-w-0 wrap-anywhere text-muted-foreground">
                  Timesheets of {filtered.name}
                </span>
                <TimesheetExport
                  of={{ account: filtered.id }}
                  today={today}
                  description="A CSV of each Stretch, and each day Not worked or Missing, of every one of the Account’s Workers you manage the time of, with any."
                />
              </div>
            )}
            {requested.notice}
          </>
        }
        rows={
          workers?.map((worker) => ({
            id: worker.id,
            href: `${sectionPaths.team}/${worker.id}${kept}`,
            title: worker.name,
            country: worker.country,
            details: [
              `${worker.role} · ${countryName(worker.country)}`,
              worker.balance,
              worker.offToday && <OffTodayLine off={worker.offToday} />,
            ].filter(Boolean),
            badges: (worker.toDecide > 0 || worker.missing > 0) && (
              <>
                {worker.toDecide > 0 && (
                  <Badge tone="warning">{worker.toDecide} to decide</Badge>
                )}
                {worker.missing > 0 && (
                  <Badge tone="warning">{worker.missing} Missing</Badge>
                )}
              </>
            ),
            group: groupOf(worker, asked),
          })) ?? requested.rows
        }
        loading={loading}
        empty={
          list.query.trim() || used.length > 0 ? (
            <NoMatch
              noun={noun}
              query={list.query}
              filters={used}
              onClear={() => address.change({ q: "", ...cleared(offered) })}
            />
          ) : requests ? (
            <NothingYet
              icon={ClipboardDocumentCheckIcon}
              noun={requestNoun}
              waiting="to decide"
            />
          ) : (
            <NothingYet icon={UsersIcon} noun={workerNoun} />
          )
        }
        paging={{
          page: list.page,
          // Only while it loads: an address past the last page shows the last.
          asked: loading ? asked.page : list.page,
          pages,
          size,
          total,
          href: (page) => pathname + searchFor({ ...asked, page }),
        }}
        renderLink={({ href, ...props }, { keepScroll }) => (
          <Link to={href} preventScrollReset={keepScroll} {...props} />
        )}
      >
        <Outlet context={{ whosOff, search: kept } satisfies TeamOutlet} />
      </ListAndDetail>
    </>
  );
}
