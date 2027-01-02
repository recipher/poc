import { UsersIcon } from "@heroicons/react/20/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Count } from "@poc/ui/components/count";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { YearSelect } from "@poc/ui/components/year-select";
import {
  type LoadingStage,
  LoadingStageProvider,
} from "@poc/ui/lib/loading-stage";
import type { Noun } from "@poc/ui/lib/noun";
import { cn } from "@poc/ui/lib/utils";
import {
  CouldntLoad,
  NoMatch,
  NothingChosen,
  NothingYet,
  RecordNotFound,
} from "@poc/ui/patterns/empty-state";
import { type Filter, showArchived } from "@poc/ui/patterns/filters";
import type { FilterValues } from "@poc/ui/patterns/filters";
import {
  InnerListAndDetail,
  ListAndDetail,
} from "@poc/ui/patterns/list-and-detail";
import type { ListRow } from "@poc/ui/patterns/list-and-detail";
import { PayRunStatusBadge } from "@poc/ui/patterns/pay-run-status-badge";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { WorkerStatusBadge } from "@poc/ui/patterns/worker-status-badge";
import { useState } from "react";

const worker: Noun = { one: "Worker", many: "Workers", a: "a", it: "they" };
const payRun: Noun = { one: "Pay run", many: "Pay runs", a: "a", it: "it" };

const people = [
  ["Ana Silva", "PT", "Carpenter", "Acme Construction", "Active"],
  ["Ben Okafor", "GB", "Site manager", "Acme Construction", "On leave"],
  ["Chloe Martin", "FR", "Electrician", "Brightside Homes", "Active"],
  ["Dara Byrne", "IE", "Roofer", "Brightside Homes", "Active"],
  ["Elif Kaya", "TR", "Quantity surveyor", "Brightside Homes", "Inactive"],
] as const;

const workers: ListRow[] = people.map(
  ([title, country, role, account, status]) => ({
    id: title.split(" ")[0]!.toLowerCase(),
    href: `#${title.split(" ")[0]!.toLowerCase()}`,
    title,
    country,
    details: [`${role} · ${account}`],
    badges: <WorkerStatusBadge status={status} />,
  }),
);

type Props = Partial<React.ComponentProps<typeof ListAndDetail>>;

/**
 * Few enough rows to fit the window: a picture is of the whole page, so paging
 * that's stuck to the window's end would be drawn over a longer list.
 *
 * An App's page, with its state for a router: what's pressed opens. As tall as the
 * window, as an App's is.
 */
function Page({ opens, children, ...props }: Props & { opens?: string }) {
  const { noun = worker, rows = workers } = props;
  const [selected, setSelected] = useState(opens);
  const record =
    "count" in rows ? undefined : rows.find(({ id }) => id === selected);
  return (
    <div className="flex min-h-svh flex-col">
      <ListAndDetail
        noun={noun}
        shows={selected ? "record" : "list"}
        selected={selected}
        backHref="#"
        search={{
          query: "",
          onSearch: () => {},
          placeholder: "Name or role",
        }}
        rows={rows}
        empty={null}
        paging={{
          page: 2,
          pages: 3,
          size: 5,
          total: 14,
          href: () => `#${selected ?? ""}`,
        }}
        renderLink={({ href, ...link }) => (
          <a
            {...link}
            href={href}
            onClick={(event) => {
              event.preventDefault();
              setSelected(href.slice(1) || undefined);
            }}
          />
        )}
        {...props}
      >
        {children ??
          (record ? (
            <RecordHeader
              title={record.title}
              badges={record.badges}
              actions={
                <Button size="sm" variant="outline">
                  Edit
                </Button>
              }
              details={[
                { label: "Email", value: "someone@example.com" },
                { label: "Start date", value: "3 March 2025" },
              ]}
            />
          ) : (
            <NothingChosen icon={UsersIcon} noun={{ one: noun.one, a: "a" }} />
          ))}
      </ListAndDetail>
    </div>
  );
}

export function NothingOpen() {
  return <Page />;
}

export function RecordOpen() {
  return <Page opens="chloe" />;
}

export function ListOnAPhone() {
  return <Page />;
}

export function RecordOnAPhone() {
  return <Page opens="chloe" />;
}

export function LastOfThePageOnAPhone() {
  return <Page opens="elif" />;
}

/** Opened from a link, so its place in the list isn't known. */
export function NotOnTheLoadedPageOnAPhone() {
  return (
    <Page shows="record" selected="zoe">
      <RecordHeader title="Zoë Ziegler" details={[]} />
    </Page>
  );
}

export function FormOnAPhone() {
  return (
    <Page shows="form" selected="chloe">
      <h2 className="text-xl font-semibold">Edit Chloe Martin</h2>
    </Page>
  );
}

const payRuns: ListRow[] = [
  {
    id: "march",
    href: "#march",
    title:
      "Brightside Homes monthly salaried · Brightside Homes (Northern Ireland) Ltd",
    details: [
      "Regular · 26 Mar 2027",
      "Next: Payroll approved, 18 Mar 2027",
      "Operations, then the Account",
    ],
    badges: (
      <>
        <PayRunStatusBadge status="in-progress" />
        <PayRunStatusBadge status="completed" />
      </>
    ),
  },
  {
    id: "long",
    href: "#long",
    title: "Donaudampfschifffahrtsgesellschaftskapitänswitwenrente",
    details: ["Supplementary · 31 Mar 2027"],
    badges: <PayRunStatusBadge status="in-progress" />,
  },
];

const overdue: Filter = {
  kind: "switch",
  name: "overdue",
  label: "Overdue only",
  chip: "Overdue",
};

/** The views above aren't counted among the filters. */
function PayRuns() {
  const [filters, setFilters] = useState<FilterValues>({ overdue: true });
  const [views, setViews] = useState({ shape: "list", when: "active" });
  return (
    <Page
      noun={payRun}
      rows={payRuns}
      opens="march"
      views={
        <>
          <ViewSwitch
            label="Pay runs view"
            fill
            current={views.shape}
            views={[
              { value: "progress", label: "Progress" },
              { value: "list", label: "List" },
            ]}
            onChoose={(shape) => setViews({ ...views, shape })}
          />
          <ViewSwitch
            label="When"
            fill
            current={views.when}
            views={[
              { value: "active", label: "Active" },
              { value: "historical", label: "Historical" },
            ]}
            onChoose={(when) => setViews({ ...views, when })}
          />
        </>
      }
      filters={{
        offered: [overdue, showArchived],
        values: filters,
        onChange: (changed) => setFilters({ ...filters, ...changed }),
      }}
      paging={{ page: 1, pages: 1, size: 5, total: 2, href: () => "#" }}
    />
  );
}

export function ViewsFilterAndLongNames() {
  return <PayRuns />;
}

export function Grouped() {
  return (
    <Page
      rows={people.map(([, , role, account], at) => ({
        ...workers[at]!,
        details: [role],
        group: account,
      }))}
      paging={undefined}
    />
  );
}

/** The first group's rows can be ticked, and its button acts on those that are. */
export function TickedTogether() {
  const [ticked, setTicked] = useState<readonly string[]>(["ana"]);
  const choose = (id: string, on: boolean) =>
    setTicked(on ? [...ticked, id] : ticked.filter((one) => one !== id));
  return (
    <Page
      noun={{ one: "request", many: "requests" }}
      notice={
        <div className="border-b px-6 py-3">
          <Alert tone="critical">
            <AlertTitle>
              Chloe Martin’s request couldn’t be approved.
            </AlertTitle>
          </Alert>
        </div>
      }
      rows={workers.slice(0, 4).map(({ id, href, title }, at) => ({
        id,
        href,
        title,
        details: ["Annual leave, 3 to 5 May 2027", "Acme Construction"],
        ...(at < 2
          ? {
              control: (
                <Checkbox
                  aria-label={`Choose ${title}`}
                  checked={ticked.includes(id)}
                  onCheckedChange={(on) => choose(id, on === true)}
                />
              ),
              group: {
                name: "Waiting for you",
                count: 2,
                foot: ticked.length > 0 && (
                  <Button size="sm">Approve {ticked.length}</Button>
                ),
              },
            }
          : {
              group: {
                name: "Brightside Homes",
                href: "#",
                linkLabel: "Only Brightside Homes",
                count: 2,
              },
            }),
      }))}
      paging={undefined}
    />
  );
}

/** In place of the list, which a wide screen shows beside it. */
export function PhoneViewOnAPhone() {
  const [view, setView] = useState("calendar");
  return (
    <Page
      views={
        <ViewSwitch
          label="View"
          fill
          current={view}
          views={[
            { value: "list", label: "Workers" },
            {
              value: "calendar",
              label: (
                <>
                  Who’s off
                  <Count of={2} />
                </>
              ),
            },
          ]}
          onChoose={setView}
        />
      }
      phoneView={
        view === "calendar"
          ? {
              name: "Who’s off",
              content: (
                <p className="p-6 text-sm">
                  Ana Silva and Ben Okafor are off this week.
                </p>
              ),
            }
          : undefined
      }
    />
  );
}

/** One row has no page to open, but something to press. */
export function RowWithNoPage() {
  return (
    <Page
      noun={{ one: "User", many: "Users" }}
      rows={[
        { id: "ana", href: "#ana", title: "Ana Silva" },
        {
          id: "ben@example.com",
          title: "ben@example.com",
          details: ["No User yet"],
          badges: (
            <Button
              size="sm"
              variant="outline"
              aria-label="Remove ben@example.com"
            >
              Remove
            </Button>
          ),
        },
      ]}
      paging={undefined}
    />
  );
}

/** Pressing "Clear search" brings the rows back. */
export function NoMatches() {
  const [query, setQuery] = useState("smith");
  return (
    <Page
      search={{ query, onSearch: setQuery }}
      rows={query ? [] : workers}
      empty={
        <NoMatch noun={worker} query={query} onClear={() => setQuery("")} />
      }
    />
  );
}

export function Empty() {
  return (
    <Page
      search={undefined}
      rows={[]}
      empty={
        <NothingYet
          icon={UsersIcon}
          noun={worker}
          renderAdd={(props) => <a href="#new" {...props} />}
        />
      }
    >
      {false}
    </Page>
  );
}

export function Failed() {
  return (
    <Page rows={[]} empty={<CouldntLoad noun={worker} onRetry={() => {}} />}>
      {false}
    </Page>
  );
}

export function NotFound() {
  return (
    <Page shows="record" selected="gone">
      <RecordNotFound icon={UsersIcon} noun={worker} />
    </Page>
  );
}

/** The next page is on its way, which the buttons step from already. */
function Loading({ stage, ...props }: Props & { stage: LoadingStage }) {
  return (
    <LoadingStageProvider value={stage}>
      <Page
        loading
        paging={{
          page: 2,
          asked: 3,
          pages: 3,
          size: 5,
          total: 14,
          href: (page) => `#page-${page}`,
        }}
        {...props}
      />
    </LoadingStageProvider>
  );
}

export function LoadingAtFirst() {
  return <Loading stage="unnoticed" />;
}

export function LoadingWithOldRows() {
  return <Loading stage="shown" />;
}

export function LoadingSlowly() {
  return <Loading stage="slow" />;
}

export function LoadingSlowlyOnAPhone() {
  return <Loading stage="slow" />;
}

/** A new search, after one that found nothing. */
export function LoadingAfterNoMatch() {
  return (
    <Loading
      stage="shown"
      search={{ query: "silva", onSearch: () => {} }}
      rows={[]}
      empty={<NoMatch noun={worker} query="smith" onClear={() => {}} />}
    />
  );
}

const awaited = { count: 5, country: true, details: 1, badges: true };

export function LoadingWithNoRows() {
  return <Loading stage="shown" rows={awaited} paging={undefined} />;
}

export function LoadingWithNoRowsSlowlyOnAPhone() {
  return <Loading stage="slow" rows={awaited} paging={undefined} />;
}

const country: Noun = { one: "Country", many: "Countries", a: "a", it: "it" };
const holiday: Noun = { one: "Holiday", many: "Holidays", a: "a", it: "it" };

const countries = (
  [
    ["fr", "France", "FR"],
    ["ie", "Ireland", "IE"],
    ["pt", "Portugal", "PT"],
    ["gb", "United Kingdom", "GB"],
  ] as const
).map(([id, title, country]) => ({ id, href: `#${id}`, title, country }));

interface ExampleHoliday {
  id: string;
  name: string;
  month: number;
  day: number;
  regions?: string;
  removed?: boolean;
}

const holidays: ExampleHoliday[] = [
  { id: "new-year", name: "New Year’s Day", month: 0, day: 1 },
  {
    id: "patrick",
    name: "St Patrick’s Day",
    month: 2,
    day: 17,
    regions: "Northern Ireland",
  },
  { id: "good-friday", name: "Good Friday", month: 2, day: 26 },
  { id: "may", name: "Early May Bank Holiday", month: 4, day: 3 },
  {
    id: "summer",
    name: "Summer Bank Holiday",
    month: 7,
    day: 30,
    regions: "England, Wales, Northern Ireland",
  },
  { id: "christmas", name: "Christmas Day", month: 11, day: 25 },
];
const removed: ExampleHoliday[] = [
  {
    id: "battle",
    name: "Battle of the Boyne",
    month: 6,
    day: 12,
    regions: "Northern Ireland",
    removed: true,
  },
  {
    id: "gala",
    name: "Gala Day",
    month: 7,
    day: 30,
    regions: "Scotland",
    removed: true,
  },
];

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const dateOf = ({ month, day }: ExampleHoliday) => `${day} ${months[month]}`;

/** One Holiday for each day of a month, a Removed one only where there's no other. */
function daysOf(listed: readonly ExampleHoliday[], month: number) {
  const days = new Map<number, ExampleHoliday>();
  for (const each of listed) {
    if (each.month !== month) continue;
    if (!days.has(each.day) || !each.removed) days.set(each.day, each);
  }
  return [...days.values()];
}

type Link = (props: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) => React.ReactElement;

/**
 * Stands in for Holidays' year calendar, and draws its days as it does: each month,
 * with only the days that have a Holiday.
 */
function Year({
  listed,
  lit,
  onLight,
  hrefOf,
  link,
}: {
  listed: readonly ExampleHoliday[];
  lit: string | undefined;
  onLight: (date: string | undefined) => void;
  hrefOf: (holiday: ExampleHoliday) => string;
  link: Link;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3">
      {months.map((name, month) => (
        <li key={name} className="min-h-16 rounded-md border p-2 text-xs">
          {name}
          <span className="mt-1 flex gap-1">
            {daysOf(listed, month).map((each) => {
              const date = dateOf(each);
              return (
                <span
                  key={date}
                  onPointerEnter={() => onLight(date)}
                  onPointerLeave={() => onLight(undefined)}
                  onFocus={() => onLight(date)}
                  onBlur={() => onLight(undefined)}
                >
                  {link({
                    href: hrefOf(each),
                    className: cn(
                      "flex size-6 items-center justify-center rounded-sm",
                      each.removed
                        ? "border border-dashed border-muted-foreground text-muted-foreground line-through"
                        : "day-holiday",
                      date === lit && "outline-2 outline-ring",
                    ),
                    children: (
                      <>
                        {each.day}
                        <span className="sr-only">
                          {` ${name}${each.removed ? " (Removed)" : ""}`}
                        </span>
                      </>
                    ),
                  })}
                </span>
              );
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A Country's Holidays, its own list beside the Countries. Its state stands for the
 * address: the Country, then the Holiday, then the view.
 */
function Countries({
  opens = "gb",
  listed = holidays,
  lights,
}: {
  opens?: string;
  listed?: readonly ExampleHoliday[];
  lights?: string;
}) {
  const [at, setAt] = useState(opens);
  const [lit, setLit] = useState(lights);
  const [year, setYear] = useState(2027);
  const [path = "", view = ""] = at.split("?");
  const [inCountry, selected] = path.split("/");
  const search = view && `?${view}`;
  const open = listed.find(({ id }) => id === selected);
  const link: Link = ({ href, ...props }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        setAt(href.slice(1));
      }}
    />
  );
  const hrefOf = ({ id }: ExampleHoliday) => `#${inCountry}/${id}${search}`;
  const shown = countries.find(({ id }) => id === inCountry);
  return (
    <div className="flex min-h-svh flex-col">
      <ListAndDetail
        noun={country}
        shows={shown ? "record" : "list"}
        selected={inCountry}
        backHref="#"
        search={{ query: "", onSearch: () => {}, placeholder: "Name or code" }}
        rows={countries}
        empty={null}
        renderLink={link}
      >
        {shown ? (
          <InnerListAndDetail
            noun={holiday}
            header={
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{shown.title}</h2>
                <Button size="sm">Add</Button>
              </div>
            }
            controls={
              <YearSelect
                year={year}
                years={[2026, 2027, 2028]}
                onChoose={setYear}
              />
            }
            shows={open ? "record" : "list"}
            selected={selected}
            backHref={`#${inCountry}${search}`}
            views={{
              current: view === "calendar" ? "overview" : "list",
              list: { label: "List", href: `#${path}` },
              overview: { label: "Calendar", href: `#${path}?calendar` },
            }}
            overview={
              <Year
                listed={listed}
                lit={lit}
                onLight={setLit}
                hrefOf={hrefOf}
                link={link}
              />
            }
            rows={listed.map((each) => ({
              id: each.id,
              href: hrefOf(each),
              title: each.name,
              details: [dateOf(each), ...(each.regions ? [each.regions] : [])],
              struckThrough: each.removed,
              badges: each.removed && (
                <Badge variant="secondary">Removed</Badge>
              ),
              highlighted: dateOf(each) === lit,
              onHighlight: (on) => setLit(on ? dateOf(each) : undefined),
            }))}
            empty={null}
            renderLink={link}
          >
            {open && (
              <RecordHeader
                title={open.name}
                actions={
                  <Button size="sm" variant="outline">
                    Edit
                  </Button>
                }
                details={[
                  { label: "Date", value: `${dateOf(open)} 2027` },
                  { label: "Regions", value: open.regions ?? "All" },
                ]}
              />
            )}
          </InnerListAndDetail>
        ) : (
          <NothingChosen icon={UsersIcon} noun={country} />
        )}
      </ListAndDetail>
    </div>
  );
}

export function InnerWithOverview() {
  return <Countries />;
}

export function InnerRecordOpen() {
  return <Countries opens="gb/good-friday" />;
}

/** Two on one day, both lit as it's pointed at. */
export function InnerStruckThroughAndHighlighted() {
  return (
    <Countries
      listed={[...holidays, ...removed].sort(
        (a, b) => a.month - b.month || a.day - b.day,
      )}
      lights="30 August"
    />
  );
}

export function InnerListOnAPhone() {
  return <Countries />;
}

export function InnerOverviewOnAPhone() {
  return <Countries opens="gb?calendar" />;
}

export function InnerRecordOnAPhone() {
  return <Countries opens="gb/good-friday" />;
}
