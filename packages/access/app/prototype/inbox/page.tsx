"use client";

/**
 * PROTOTYPE, throwaway (wayfinder #194, "What does the Inbox App look like?").
 * Lives only on the `prototype/inbox-app` branch: never merge it.
 *
 * Three structurally different Inbox pages, hosted in Access because the
 * Inbox App will be a Next.js App like it (ADR 0008), so it sits in a real
 * Shell frame. `?inbox=A|B|C` switches the variant and
 * `?inbox-data=empty|few|many` the Notifications. State is in memory:
 * nothing calls a vendor or navigates. A click records where it would have
 * gone, in the floating bar. The wording is a placeholder (#196).
 *
 * In the Shell this shows under Access in the sidebar; the real Inbox has no
 * sidebar entry, so picture the sidebar with nothing selected.
 */
import {
  ArchiveBoxArrowDownIcon,
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  CheckIcon,
  EllipsisHorizontalIcon,
  EnvelopeIcon,
  EnvelopeOpenIcon,
  IdentificationIcon,
  InboxIcon,
  UsersIcon,
} from "@heroicons/react/16/solid";
import {
  BellSlashIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@heroicons/react/20/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useState } from "react";

// ---------- sample data ----------

type Kind = "added" | "edited" | "archived" | "restored";
type AppKey = "worker" | "account";
type Note = {
  id: string;
  app: AppKey;
  kind: Kind;
  record: string;
  author: string;
  fields?: string[];
  when: string;
  day: "Today" | "Yesterday" | "This week" | "Older";
  read: boolean;
  /** Archiving a Notification: its name is still open (fog on the map). */
  archived: boolean;
  location: string;
};

const authors = ["Alice Smith", "Raj Patel", "Mei Chen", "Tom Okafor"];
const workers = ["Jane Doe", "Sam Rivers", "Priya Nair", "Leo Martin"];
const accounts = ["Acme Ltd", "Northwind", "Globex UK", "Initech"];
const times: [string, Note["day"]][] = [
  ["2m", "Today"],
  ["14m", "Today"],
  ["1h", "Today"],
  ["3h", "Today"],
  ["Yesterday 16:20", "Yesterday"],
  ["Yesterday 09:05", "Yesterday"],
  ["Thu", "This week"],
  ["Tue", "This week"],
  ["12 Nov", "Older"],
];
const kinds: Kind[] = ["edited", "added", "edited", "archived", "restored"];
const fieldSets = [
  ["address"],
  ["email", "phone"],
  ["status"],
  ["name", "country", "start date"],
];

function make(n: number, unread: number, archived = 0): Note[] {
  return Array.from({ length: n }, (_, i) => {
    const app: AppKey = i % 3 === 1 ? "account" : "worker";
    const record = (app === "worker" ? workers : accounts)[i % 4]!;
    const kind = kinds[i % kinds.length]!;
    const [when, day] = times[Math.min(i, times.length - 1)]!;
    return {
      id: String(i),
      app,
      kind,
      record,
      author: authors[i % authors.length]!,
      fields: kind === "edited" ? fieldSets[i % fieldSets.length] : undefined,
      when,
      day,
      read: i >= unread,
      archived: i >= n - archived,
      location: `/${app}/${app === "worker" ? "workers" : "accounts"}/${100 + i}`,
    };
  });
}

const scenarios = {
  empty: () => [],
  few: () => make(4, 2),
  many: () => make(42, 17, 6),
} satisfies Record<string, () => Note[]>;
type Scenario = keyof typeof scenarios;

const appName: Record<AppKey, string> = {
  worker: "Worker",
  account: "Account",
};
const AppGlyph: Record<AppKey, typeof UsersIcon> = {
  worker: UsersIcon,
  account: IdentificationIcon,
};

/** Placeholder wording: what each Notification says is #196. */
function sentence(n: Note) {
  switch (n.kind) {
    case "added":
      return (
        <>
          You now own {appName[n.app]} <b>{n.record}</b>
        </>
      );
    case "edited":
      return (
        <>
          {n.author} changed <b>{n.record}</b>’s {n.fields!.join(", ")}
        </>
      );
    case "archived":
      return (
        <>
          {n.author} archived <b>{n.record}</b>
        </>
      );
    case "restored":
      return (
        <>
          {n.author} restored <b>{n.record}</b>
        </>
      );
  }
}

// ---------- shared state ----------

type Inbox = {
  notes: Note[];
  open: (n: Note) => void;
  setRead: (ids: string[], read: boolean) => void;
  setArchived: (ids: string[], archived: boolean) => void;
  markAllRead: (app?: AppKey) => void;
};

type AppFilter = "all" | AppKey;

function AppSelect({
  value,
  onChange,
}: {
  value: AppFilter;
  onChange: (v: AppFilter) => void;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as AppFilter)}>
      <SelectTrigger size="sm" className="w-40" aria-label="App">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Apps</SelectItem>
        <SelectItem value="worker">Worker</SelectItem>
        <SelectItem value="account">Account</SelectItem>
      </SelectContent>
    </Select>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md border p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          className={cn(
            "cursor-pointer rounded px-2.5 py-1 text-sm",
            v === value
              ? "bg-muted font-medium text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
          onClick={() => onChange(v)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
      <BellSlashIcon className="size-8" />
      <span className="font-medium text-foreground">{title}</span>
      <span className="text-sm">{hint}</span>
    </div>
  );
}

const nothingYet = (
  <Empty
    title="Nothing yet"
    hint="Changes to the Workers and Accounts you own appear here."
  />
);

// ---------- Variant A: one list, filters on top, actions on hover ----------

function VariantA({ notes, open, setRead, setArchived, markAllRead }: Inbox) {
  const [app, setApp] = useState<AppFilter>("all");
  const [show, setShow] = useState<"all" | "unread">("all");
  const [limit, setLimit] = useState(15);
  const live = notes.filter((n) => !n.archived);
  const shown = live.filter(
    (n) => (app === "all" || n.app === app) && (show === "all" || !n.read),
  );
  const unread = live.filter((n) => !n.read).length;

  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col gap-4 p-6">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Inbox</h1>
          <p className="text-sm text-muted-foreground">
            {unread ? `${unread} unread` : "You’re all caught up"}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={unread === 0}
          onClick={() => markAllRead()}
        >
          <CheckIcon className="size-4" />
          Mark all read
        </Button>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <AppSelect value={app} onChange={setApp} />
        <Segmented
          value={show}
          onChange={setShow}
          options={[
            ["all", "All"],
            ["unread", "Unread"],
          ]}
        />
      </div>
      {live.length === 0 ? (
        nothingYet
      ) : shown.length === 0 ? (
        <Empty
          title={show === "unread" ? "No unread Notifications" : "None here"}
          hint="Try another App, or show all."
        />
      ) : (
        <>
          <ul className="divide-y rounded-lg border">
            {shown.slice(0, limit).map((n) => {
              const Icon = AppGlyph[n.app];
              return (
                <li
                  key={n.id}
                  className={cn(
                    "group flex items-start gap-3 px-4 py-3 hover:bg-muted/50",
                    n.read && "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      n.read ? "bg-transparent" : "bg-primary",
                    )}
                  />
                  <button
                    className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 text-left"
                    onClick={() => open(n)}
                  >
                    <span className={cn(!n.read && "font-medium")}>
                      {sentence(n)}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Icon className="size-3.5" />
                      {appName[n.app]} · {n.when}
                    </span>
                  </button>
                  <span className="flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 max-sm:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={n.read ? "Mark unread" : "Mark read"}
                      title={n.read ? "Mark unread" : "Mark read"}
                      onClick={() => setRead([n.id], !n.read)}
                    >
                      {n.read ? (
                        <EnvelopeIcon className="size-4" />
                      ) : (
                        <EnvelopeOpenIcon className="size-4" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Archive"
                      title="Archive"
                      onClick={() => setArchived([n.id], true)}
                    >
                      <ArchiveBoxArrowDownIcon className="size-4" />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
          {shown.length > limit && (
            <Button
              variant="ghost"
              className="self-center"
              onClick={() => setLimit((l) => l + 15)}
            >
              Show more
            </Button>
          )}
          <p className="text-center text-xs text-muted-foreground">
            Archived Notifications are gone from here. There’s no view of them.
          </p>
        </>
      )}
    </main>
  );
}

// ---------- Variant B: mail client, folders beside a selectable list ----------

type Folder = AppFilter | "archived";

function VariantB({ notes, open, setRead, setArchived, markAllRead }: Inbox) {
  const [folder, setFolder] = useState<Folder>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const size = 10;

  const live = notes.filter((n) => !n.archived);
  const unreadIn = (a: AppFilter) =>
    live.filter((n) => !n.read && (a === "all" || n.app === a)).length;
  const inFolder =
    folder === "archived"
      ? notes.filter((n) => n.archived)
      : live.filter((n) => folder === "all" || n.app === folder);
  const shown = inFolder.filter((n) => !unreadOnly || !n.read);
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const current = Math.min(page, pages);
  const pageNotes = shown.slice((current - 1) * size, current * size);
  const picked = [...selected].filter((id) => shown.some((n) => n.id === id));

  const go = (f: Folder) => {
    setFolder(f);
    setSelected(new Set());
    setPage(1);
  };
  const toggle = (id: string) =>
    setSelected((s) => {
      const t = new Set(s);
      if (t.has(id)) t.delete(id);
      else t.add(id);
      return t;
    });

  const folders: [Folder, string, typeof InboxIcon][] = [
    ["all", "All Apps", InboxIcon],
    ["worker", "Worker", UsersIcon],
    ["account", "Account", IdentificationIcon],
  ];

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <nav
        aria-label="Inbox folders"
        className="flex flex-col gap-4 md:w-56 md:shrink-0 md:border-r md:pr-6"
      >
        <h1 className="text-2xl font-semibold">Inbox</h1>
        {/* Wide: a rail. Narrow: a select. */}
        <ul className="hidden flex-col gap-1 md:flex">
          {folders.map(([f, label, Icon]) => (
            <li key={f}>
              <button
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-muted",
                  folder === f && "bg-muted font-medium",
                )}
                onClick={() => go(f)}
              >
                <Icon className="size-4" />
                <span className="flex-1">{label}</span>
                {unreadIn(f as AppFilter) > 0 && (
                  <Badge variant="secondary">{unreadIn(f as AppFilter)}</Badge>
                )}
              </button>
            </li>
          ))}
          <li className="mt-3 border-t pt-3">
            <button
              className={cn(
                "flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-muted-foreground hover:bg-muted",
                folder === "archived" && "bg-muted font-medium text-foreground",
              )}
              onClick={() => go("archived")}
            >
              <ArchiveBoxIcon className="size-4" />
              Archived
            </button>
          </li>
        </ul>
        <Select value={folder} onValueChange={(v) => go(v as Folder)}>
          <SelectTrigger className="w-full md:hidden" aria-label="Folder">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {folders.map(([f, label]) => (
              <SelectItem key={f} value={f}>
                {label}
                {unreadIn(f as AppFilter) > 0 &&
                  ` (${unreadIn(f as AppFilter)})`}
              </SelectItem>
            ))}
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
      </nav>

      <section className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex min-h-9 flex-wrap items-center gap-2">
          <input
            type="checkbox"
            aria-label="Select all on this page"
            className="size-4"
            checked={
              pageNotes.length > 0 && pageNotes.every((n) => selected.has(n.id))
            }
            onChange={(e) =>
              setSelected(
                e.target.checked
                  ? new Set(pageNotes.map((n) => n.id))
                  : new Set(),
              )
            }
          />
          {picked.length > 0 ? (
            <>
              <span className="text-sm">{picked.length} selected</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRead(picked, true);
                  setSelected(new Set());
                }}
              >
                <EnvelopeOpenIcon className="size-4" /> Mark read
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRead(picked, false);
                  setSelected(new Set());
                }}
              >
                <EnvelopeIcon className="size-4" /> Mark unread
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setArchived(picked, folder !== "archived");
                  setSelected(new Set());
                }}
              >
                {folder === "archived" ? (
                  <>
                    <ArrowUturnLeftIcon className="size-4" /> Move to Inbox
                  </>
                ) : (
                  <>
                    <ArchiveBoxArrowDownIcon className="size-4" /> Archive
                  </>
                )}
              </Button>
            </>
          ) : (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={unreadOnly}
                  onChange={(e) => {
                    setUnreadOnly(e.target.checked);
                    setPage(1);
                  }}
                />
                Unread only
              </label>
              {folder !== "archived" && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  disabled={unreadIn(folder) === 0}
                  onClick={() =>
                    markAllRead(folder === "all" ? undefined : folder)
                  }
                >
                  <CheckIcon className="size-4" />
                  Mark all read
                  {folder !== "all" && ` in ${appName[folder]}`}
                </Button>
              )}
            </>
          )}
        </div>

        {notes.length === 0 ? (
          nothingYet
        ) : shown.length === 0 ? (
          folder === "archived" ? (
            <Empty
              title="Nothing archived"
              hint="Archive a Notification to tidy it out of the Inbox."
            />
          ) : (
            <Empty
              title={unreadOnly ? "No unread Notifications" : "None here"}
              hint={
                folder === "all"
                  ? "You’re all caught up."
                  : `Nothing from ${appName[folder]} yet.`
              }
            />
          )
        ) : (
          <>
            <ul className="flex flex-col">
              {pageNotes.map((n) => {
                const Icon = AppGlyph[n.app];
                return (
                  <li
                    key={n.id}
                    className={cn(
                      "flex items-center gap-3 border-b px-2 py-2.5 hover:bg-muted/50",
                      selected.has(n.id) && "bg-muted",
                    )}
                  >
                    <input
                      type="checkbox"
                      aria-label="Select"
                      className="size-4"
                      checked={selected.has(n.id)}
                      onChange={() => toggle(n.id)}
                    />
                    <Icon
                      className={cn(
                        "size-4 shrink-0",
                        n.read ? "text-muted-foreground" : "text-primary",
                      )}
                    />
                    <button
                      className={cn(
                        "min-w-0 flex-1 cursor-pointer truncate text-left",
                        n.read ? "text-muted-foreground" : "font-semibold",
                      )}
                      onClick={() => open(n)}
                    >
                      {sentence(n)}
                    </button>
                    {folder === "all" && (
                      <span className="hidden text-xs text-muted-foreground sm:inline">
                        {appName[n.app]}
                      </span>
                    )}
                    <span className="w-24 shrink-0 text-right text-xs text-muted-foreground">
                      {n.when}
                    </span>
                  </li>
                );
              })}
            </ul>
            <nav className="flex items-center justify-between gap-3">
              <Button
                variant="outline"
                size="icon-sm"
                disabled={current <= 1}
                aria-label="Previous page"
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeftIcon className="size-4" />
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {current} of {pages}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                disabled={current >= pages}
                aria-label="Next page"
                onClick={() => setPage(current + 1)}
              >
                <ChevronRightIcon className="size-4" />
              </Button>
            </nav>
          </>
        )}
      </section>
    </main>
  );
}

// ---------- Variant C: a timeline grouped by day, chip filters, row menu ----------

function VariantC({ notes, open, setRead, setArchived, markAllRead }: Inbox) {
  const [apps, setApps] = useState<Set<AppKey>>(new Set());
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [withArchived, setWithArchived] = useState(false);

  const shown = notes.filter(
    (n) =>
      (withArchived || !n.archived) &&
      (apps.size === 0 || apps.has(n.app)) &&
      (!unreadOnly || !n.read),
  );
  const unread = notes.filter((n) => !n.archived && !n.read).length;
  const days = ["Today", "Yesterday", "This week", "Older"] as const;
  const toggleApp = (a: AppKey) =>
    setApps((s) => {
      const t = new Set(s);
      if (t.has(a)) t.delete(a);
      else t.add(a);
      return t;
    });

  const Chip = ({
    on,
    onClick,
    children,
  }: {
    on: boolean;
    onClick: () => void;
    children: React.ReactNode;
  }) => (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-sm",
        on
          ? "border-primary bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );

  return (
    <main className="mx-auto flex min-h-svh max-w-4xl flex-col gap-5 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold">
          Inbox{" "}
          {unread > 0 && (
            <span className="text-base font-normal text-muted-foreground">
              · {unread} unread
            </span>
          )}
        </h1>
        <Button
          size="sm"
          variant="link"
          className="h-auto p-0"
          disabled={unread === 0}
          onClick={() => markAllRead()}
        >
          Mark all read
        </Button>
      </header>
      <div className="flex flex-wrap gap-2">
        <Chip on={apps.has("worker")} onClick={() => toggleApp("worker")}>
          <UsersIcon className="size-4" /> Worker
        </Chip>
        <Chip on={apps.has("account")} onClick={() => toggleApp("account")}>
          <IdentificationIcon className="size-4" /> Account
        </Chip>
        <span className="mx-1 w-px bg-border" />
        <Chip on={unreadOnly} onClick={() => setUnreadOnly((u) => !u)}>
          Unread
        </Chip>
        <Chip on={withArchived} onClick={() => setWithArchived((w) => !w)}>
          <ArchiveBoxIcon className="size-4" /> Include archived
        </Chip>
      </div>

      {notes.length === 0 ? (
        nothingYet
      ) : shown.length === 0 ? (
        <Empty title="Nothing matches" hint="Clear a filter to see more." />
      ) : (
        days.map((day) => {
          const group = shown.filter((n) => n.day === day);
          if (group.length === 0) return null;
          return (
            <section key={day} className="flex flex-col gap-1">
              <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {day}
              </h2>
              <ol className="relative flex flex-col border-l pl-5">
                {group.map((n) => {
                  const Icon = AppGlyph[n.app];
                  return (
                    <li key={n.id} className="group relative py-2">
                      <span
                        className={cn(
                          "absolute top-3 -left-[27px] flex size-3.5 items-center justify-center rounded-full border-2 border-background",
                          n.read ? "bg-muted-foreground/30" : "bg-primary",
                        )}
                      />
                      <div
                        className={cn(
                          "flex items-start gap-3 rounded-md p-2 hover:bg-muted/50",
                          n.archived && "opacity-60",
                        )}
                      >
                        <button
                          className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 text-left"
                          onClick={() => open(n)}
                        >
                          <span
                            className={cn(
                              n.read
                                ? "text-muted-foreground"
                                : "text-foreground",
                            )}
                          >
                            {sentence(n)}
                          </span>
                          <span className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Badge variant="outline" className="gap-1">
                              <Icon className="size-3" />
                              {appName[n.app]}
                            </Badge>
                            {n.when}
                            {n.archived && <Badge>Archived</Badge>}
                          </span>
                        </button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Actions"
                            >
                              <EllipsisHorizontalIcon className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => setRead([n.id], !n.read)}
                            >
                              {n.read ? "Mark unread" : "Mark read"}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => setArchived([n.id], !n.archived)}
                            >
                              {n.archived ? "Unarchive" : "Archive"}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })
      )}
    </main>
  );
}

// ---------- switcher ----------

const variants = {
  A: { name: "One list, hover actions", C: VariantA },
  B: { name: "Folders + bulk select", C: VariantB },
  C: { name: "Timeline by day, chips", C: VariantC },
} as const;
type Key = keyof typeof variants;
const keys = Object.keys(variants) as Key[];
const scenarioKeys = Object.keys(scenarios) as Scenario[];

function setParam(name: string, value: string) {
  const url = new URL(window.location.href);
  url.searchParams.set(name, value);
  window.history.replaceState(window.history.state, "", url);
}

export default function InboxPrototype() {
  const [mounted, setMounted] = useState(false);
  const [variant, setVariant] = useState<Key>("A");
  const [scenario, setScenario] = useState<Scenario>("many");
  const [notes, setNotes] = useState<Note[]>(scenarios.many());
  const [last, setLast] = useState("nothing yet");

  /* eslint-disable react-hooks/set-state-in-effect -- prototype */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get("inbox")?.toUpperCase();
    const s = params.get("inbox-data");
    if (v && v in variants) setVariant(v as Key);
    if (s && s in scenarios) {
      setScenario(s as Scenario);
      setNotes(scenarios[s as Scenario]());
    }
    setMounted(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const step = (by: number) =>
    setVariant((v) => {
      const next = keys[(keys.indexOf(v) + by + keys.length) % keys.length]!;
      setParam("inbox", next);
      return next;
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (process.env.NODE_ENV === "production") return null;

  const update = (ids: string[], change: Partial<Note>) =>
    setNotes((ns) =>
      ns.map((n) => (ids.includes(n.id) ? { ...n, ...change } : n)),
    );

  const inbox: Inbox = {
    notes,
    open: (n) => {
      update([n.id], { read: true });
      setLast(`marked read, would open ${n.location}`);
    },
    setRead: (ids, read) => {
      update(ids, { read });
      setLast(`marked ${ids.length} ${read ? "read" : "unread"}`);
    },
    setArchived: (ids, archived) => {
      update(ids, { archived });
      setLast(`${archived ? "archived" : "unarchived"} ${ids.length}`);
    },
    markAllRead: (app) => {
      setNotes((ns) =>
        ns.map((n) => (!app || n.app === app ? { ...n, read: true } : n)),
      );
      setLast(app ? `marked all ${appName[app]} read` : "marked all read");
    },
  };
  const Current = variants[variant].C;
  const unread = notes.filter((n) => !n.read && !n.archived).length;

  return (
    <>
      <Current {...inbox} />
      {mounted && (
        <div className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-full bg-neutral-900 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow-lg ring-2 ring-amber-400 max-sm:bottom-2 max-sm:flex-wrap max-sm:justify-center max-sm:rounded-xl">
          <span className="font-semibold text-amber-400">PROTOTYPE</span>
          <button
            className="cursor-pointer"
            aria-label="Previous variant"
            onClick={() => step(-1)}
          >
            <ChevronLeftIcon className="size-4" />
          </button>
          <span>
            {variant} ({variants[variant].name})
          </span>
          <button
            className="cursor-pointer"
            aria-label="Next variant"
            onClick={() => step(1)}
          >
            <ChevronRightIcon className="size-4" />
          </button>
          <span className="flex gap-1">
            {scenarioKeys.map((s) => (
              <button
                key={s}
                className={cn(
                  "cursor-pointer rounded-full px-2",
                  s === scenario ? "bg-white text-neutral-900" : "bg-white/10",
                )}
                onClick={() => {
                  setScenario(s);
                  setNotes(scenarios[s]());
                  setParam("inbox-data", s);
                  setLast("reset");
                }}
              >
                {s}
              </button>
            ))}
          </span>
          <span className="text-white/70">
            {notes.length} total · {unread} unread · {last}
          </span>
        </div>
      )}
    </>
  );
}
