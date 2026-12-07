/**
 * PROTOTYPE, throwaway (wayfinder #193, "What do the bell and its popover look like?").
 * Lives only on the `prototype/notification-bell` branch: never merge it.
 *
 * Three structurally different bells in the real header, switchable with
 * `?bell=A|B|C`, plus `?bell-data=empty|few|many` for the Notifications.
 * State is in memory; nothing calls a vendor or navigates. A click records
 * where it would have gone, shown in the floating bar.
 */
import {
  BellAlertIcon,
  BellIcon,
  BellSlashIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@heroicons/react/20/solid";
import {
  ArchiveBoxIcon,
  CheckIcon,
  IdentificationIcon,
  UsersIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@poc/ui/components/sheet";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useState } from "react";

// ---------- sample data ----------

type Kind = "added" | "edited" | "archived" | "restored";
type Note = {
  id: string;
  app: "worker" | "account";
  kind: Kind;
  record: string;
  author: string;
  /** What changed, for edits. */
  fields?: string[];
  when: string;
  read: boolean;
  location: string;
};

const authors = ["Alice Smith", "Raj Patel", "Mei Chen", "Tom Okafor"];
const workers = ["Jane Doe", "Sam Rivers", "Priya Nair", "Leo Martin"];
const accounts = ["Acme Ltd", "Northwind", "Globex UK", "Initech"];
const times = ["2m", "14m", "1h", "3h", "Yesterday", "2d", "4d", "1w"];
const kinds: Kind[] = ["edited", "added", "edited", "archived", "restored"];
const fieldSets = [
  ["address"],
  ["email", "phone"],
  ["status"],
  ["name", "country", "start date"],
];

function make(n: number, unread: number): Note[] {
  return Array.from({ length: n }, (_, i) => {
    const app = i % 3 === 1 ? "account" : "worker";
    const record = (app === "worker" ? workers : accounts)[i % 4]!;
    const kind = kinds[i % kinds.length]!;
    return {
      id: String(i),
      app,
      kind,
      record,
      author: authors[i % authors.length]!,
      fields: kind === "edited" ? fieldSets[i % fieldSets.length] : undefined,
      when: times[Math.min(i, times.length - 1)]!,
      read: i >= unread,
      location: `/${app}/${app === "worker" ? "workers" : "accounts"}/${100 + i}`,
    };
  });
}

const scenarios = {
  empty: () => [],
  few: () => make(3, 2),
  many: () => make(30, 24),
} satisfies Record<string, () => Note[]>;
type Scenario = keyof typeof scenarios;

/** Placeholder wording: what each Notification says is #196. */
function sentence(n: Note) {
  const what = n.app === "worker" ? "Worker" : "Account";
  switch (n.kind) {
    case "added":
      return (
        <>
          You now own {what} <b>{n.record}</b>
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

function AppIcon({ n, className }: { n: Note; className?: string }) {
  const Icon =
    n.kind === "archived"
      ? ArchiveBoxIcon
      : n.app === "worker"
        ? UsersIcon
        : IdentificationIcon;
  return <Icon className={cn("size-4 shrink-0", className)} />;
}

const appLabel = (n: Note) => (n.app === "worker" ? "Worker" : "Account");
const countLabel = (c: number) => (c > 99 ? "99+" : String(c));

// ---------- shared state ----------

type Bell = {
  notes: Note[];
  unread: number;
  open: (n: Note) => void;
  markAllRead: () => void;
  viewAll: () => void;
};

const latest = 6;

// ---------- Variant A: popover of cards ----------

function VariantA({ notes, unread, open, markAllRead, viewAll }: Bell) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="relative cursor-pointer"
          aria-label={`Notifications, ${unread} unread`}
        >
          <BellIcon className="size-5" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white">
              {countLabel(unread)}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-96 gap-0 p-0 max-sm:w-[calc(100vw-1rem)]"
      >
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="font-semibold">Notifications</span>
          <Button
            variant="link"
            size="sm"
            className="h-auto cursor-pointer p-0"
            disabled={unread === 0}
            onClick={markAllRead}
          >
            Mark all read
          </Button>
        </div>
        {notes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-muted-foreground">
            <BellSlashIcon className="size-8" />
            <span>No Notifications yet</span>
          </div>
        ) : (
          <ul className="max-h-[60vh] overflow-y-auto">
            {notes.slice(0, latest).map((n) => (
              <li key={n.id}>
                <button
                  className={cn(
                    "flex w-full cursor-pointer gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-accent",
                    !n.read && "bg-primary/5",
                  )}
                  onClick={() => {
                    open(n);
                    setOpen(false);
                  }}
                >
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted">
                    <AppIcon n={n} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      className={cn(
                        "[&_b]:font-semibold",
                        n.read && "text-muted-foreground [&_b]:font-medium",
                      )}
                    >
                      {sentence(n)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {appLabel(n)} · {n.when}
                    </span>
                  </span>
                  {!n.read && (
                    <span
                      className="mt-2 size-2 shrink-0 rounded-full bg-primary"
                      aria-label="Unread"
                    />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t p-2">
          <Button
            variant="ghost"
            className="w-full cursor-pointer"
            onClick={() => {
              viewAll();
              setOpen(false);
            }}
          >
            View all
            {notes.length > latest && (
              <span className="text-muted-foreground">({notes.length})</span>
            )}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ---------- Variant B: side sheet, New / Earlier ----------

function VariantB({ notes, unread, open, markAllRead, viewAll }: Bell) {
  const [isOpen, setOpen] = useState(false);
  const shown = notes.slice(0, 10);
  const fresh = shown.filter((n) => !n.read);
  const earlier = shown.filter((n) => n.read);
  const row = (n: Note) => (
    <li key={n.id}>
      <button
        className="flex w-full cursor-pointer items-start gap-3 rounded-md p-2 text-left hover:bg-accent"
        onClick={() => {
          open(n);
          setOpen(false);
        }}
      >
        <AppIcon
          n={n}
          className={cn("mt-0.5", n.read && "text-muted-foreground")}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={cn(
              "[&_b]:font-semibold",
              n.read && "text-muted-foreground",
            )}
          >
            {sentence(n)}
          </span>
          <span className="text-xs text-muted-foreground">
            {appLabel(n)} · {n.when}
          </span>
        </span>
      </button>
    </li>
  );
  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="cursor-pointer gap-1.5"
          aria-label={`Notifications, ${unread} unread`}
        >
          {unread > 0 ? (
            <BellAlertIcon className="size-5 text-primary" />
          ) : (
            <BellIcon className="size-5" />
          )}
          {unread > 0 && (
            <span className="rounded-md bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
              {countLabel(unread)}
              <span className="max-md:hidden"> new</span>
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-96 flex-col max-sm:w-full">
        <SheetHeader className="flex-row items-center justify-between pr-12">
          <div>
            <SheetTitle>Notifications</SheetTitle>
            <SheetDescription>
              {unread === 0 ? "You’re all caught up" : `${unread} unread`}
            </SheetDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            disabled={unread === 0}
            onClick={markAllRead}
          >
            <CheckIcon />
            Mark all read
          </Button>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-2">
          {notes.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-16 text-muted-foreground">
              <BellSlashIcon className="size-8" />
              <span>Nothing yet. Changes to what you own appear here.</span>
            </div>
          )}
          {fresh.length > 0 && (
            <section className="mb-4">
              <h3 className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                New
              </h3>
              <ul>{fresh.map(row)}</ul>
            </section>
          )}
          {earlier.length > 0 && (
            <section>
              <h3 className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Earlier
              </h3>
              <ul>{earlier.map(row)}</ul>
            </section>
          )}
        </div>
        <div className="border-t p-4">
          <Button
            className="w-full cursor-pointer"
            onClick={() => {
              viewAll();
              setOpen(false);
            }}
          >
            View all in Inbox
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ---------- Variant C: compact menu; small screens go straight to the Inbox ----------

function VariantC({ notes, unread, open, markAllRead, viewAll }: Bell) {
  const trigger = (
    <span className="relative">
      <BellIcon className="size-5" />
      {unread > 0 && (
        <span className="absolute top-0 right-0 size-2 rounded-full bg-destructive ring-2 ring-background" />
      )}
    </span>
  );
  return (
    <>
      {/* Small screens: no popover, the bell is a link to the Inbox. */}
      <Button
        variant="ghost"
        size="icon-sm"
        className="cursor-pointer md:hidden"
        aria-label={`Notifications, ${unread} unread`}
        onClick={viewAll}
      >
        {trigger}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer max-md:hidden"
            aria-label={`Notifications, ${unread} unread`}
          >
            {trigger}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuLabel className="flex items-center justify-between">
            Notifications
            <span className="font-normal text-muted-foreground">
              {unread} unread
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {notes.length === 0 && (
            <div className="px-2 py-6 text-center text-muted-foreground">
              None yet
            </div>
          )}
          {notes.slice(0, 8).map((n) => (
            <DropdownMenuItem
              key={n.id}
              className="cursor-pointer gap-2"
              onSelect={() => open(n)}
            >
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  n.read ? "bg-transparent" : "bg-primary",
                )}
              />
              <span
                className={cn(
                  "min-w-0 flex-1 truncate [&_b]:font-normal",
                  n.read ? "text-muted-foreground" : "font-medium",
                )}
              >
                {sentence(n)}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {n.when}
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="cursor-pointer"
            disabled={unread === 0}
            onSelect={(e) => {
              e.preventDefault();
              markAllRead();
            }}
          >
            <CheckIcon />
            Mark all read
          </DropdownMenuItem>
          <DropdownMenuItem className="cursor-pointer" onSelect={viewAll}>
            <ChevronRightIcon />
            View all
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

// ---------- switcher ----------

const variants = {
  A: { name: "Popover of cards", C: VariantA },
  B: { name: "Side sheet, New / Earlier", C: VariantB },
  C: { name: "Compact menu, dot only", C: VariantC },
} as const;
type Key = keyof typeof variants;
const keys = Object.keys(variants) as Key[];
const scenarioKeys = Object.keys(scenarios) as Scenario[];

function setParam(name: string, value: string) {
  const url = new URL(window.location.href);
  url.searchParams.set(name, value);
  window.history.replaceState(window.history.state, "", url);
}

export function NotificationBellPrototype() {
  const [mounted, setMounted] = useState(false);
  const [variant, setVariant] = useState<Key>("A");
  const [scenario, setScenario] = useState<Scenario>("few");
  const [notes, setNotes] = useState<Note[]>(scenarios.few());
  const [last, setLast] = useState("nothing yet");

  // Read the URL after hydration, so the server's render matches.
  /* eslint-disable react-hooks/set-state-in-effect -- prototype */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get("bell")?.toUpperCase();
    const s = params.get("bell-data");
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
      setParam("bell", next);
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

  const unread = notes.filter((n) => !n.read).length;
  const bell: Bell = {
    notes,
    unread,
    open: (n) => {
      setNotes((ns) =>
        ns.map((m) => (m.id === n.id ? { ...m, read: true } : m)),
      );
      setLast(`marked read, would open ${n.location}`);
    },
    markAllRead: () => {
      setNotes((ns) => ns.map((m) => ({ ...m, read: true })));
      setLast("marked all read");
    },
    viewAll: () => setLast("would open /inbox"),
  };
  const Current = variants[variant].C;

  return (
    <>
      <Current {...bell} />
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
                  setParam("bell-data", s);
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
