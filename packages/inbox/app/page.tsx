"use client";

import {
  ArchiveBoxArrowDownIcon,
  ArrowUturnLeftIcon,
  CheckIcon,
  EnvelopeIcon as MarkUnreadIcon,
  EnvelopeOpenIcon,
} from "@heroicons/react/16/solid";
import {
  ArchiveBoxIcon,
  BellSlashIcon,
  EnvelopeIcon,
  InboxIcon,
} from "@heroicons/react/20/solid";
import { findApp } from "@poc/chrome/apps";
import { AppHeader } from "@poc/chrome/components/app-header";
import { timeAgo } from "@poc/chrome/time-ago";
import { ShellLink } from "@poc/frame/next";
import {
  type Notification,
  pageSize,
  useConnected,
  useNotifications,
} from "@poc/notifications";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Pager } from "@poc/ui/components/pager";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useInboxSetup } from "./components/inbox-setup";
import {
  appFoldersFor,
  type Folder,
  folderFrom,
  folderHref,
} from "./lib/folder";

/** The small-screen select's values for All Apps and Done, which no App's slug is. */
const allApps = "all";
const doneFolder = "done";

/**
 * The Inbox: the Notifications the User has that aren't done, newest first,
 * `pageSize` to a page, beside a rail of folders: All Apps, each App
 * Notifications come from that the User can see, and Done. The folder and
 * page are in the
 * address. Rows can be selected, on this page, for Mark read, Mark unread
 * and Mark done (in Done, Move to Inbox). A row opens its record in its App
 * in the Shell, marking it read first; in Isolation, with no Shell to go
 * to, rows are disabled links. A page past the end shows the last. It
 * opens with its App header, just "Inbox", the rail starting at the line.
 */
export default function InboxPage() {
  const { settings, shellOrigin, visibleApps } = useInboxSetup();
  // Only the Apps the User can see: Holidays' for Administrators alone.
  const appFolders = appFoldersFor(visibleApps);
  const client = useNotifications(settings);
  const connected = useConnected(client);
  const search = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const folder = folderFrom(search, appFolders);
  const { done, app, unread, page } = folder;
  const queryClient = useQueryClient();
  const { data, error } = useQuery({
    queryKey: ["notifications", settings?.subscriberId, "list", folder],
    queryFn: () => client!.list(done ? { page, done } : { page, app, unread }),
    enabled: !!client,
  });
  const { data: counts } = useQuery({
    queryKey: ["notifications", settings?.subscriberId, "counts"],
    queryFn: () => client!.unreadCounts(appFolders.map(({ slug }) => slug)),
    enabled: !!client,
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  // When the page was drawn: the rows' times are as of then.
  const [now] = useState(() => Date.now());

  const hrefFor = (to: Partial<Folder>) =>
    folderHref(pathname, { ...folder, ...to });

  const lastPage = data && page > pages ? hrefFor({ page: pages }) : undefined;
  useEffect(() => {
    if (lastPage) router.replace(lastPage, { scroll: false });
  }, [lastPage, router]);

  // Live: the counts and the list follow every change to what's unread
  // (marks made elsewhere, the bell's and toasts' included, which would
  // leave the rows stale), and the list each arrival that fits it.
  useEffect(() => {
    if (!client) return;
    // Both without `what`.
    const refresh = (...what: ["list"] | []) =>
      queryClient.invalidateQueries({
        queryKey: ["notifications", settings?.subscriberId, ...what],
      });
    const stops = [
      client.onUnreadCount(() => void refresh()),
      client.onReceived((notification) => {
        const fits =
          !done &&
          !notification.done &&
          (!app || notification.app === app) &&
          (!unread || !notification.read);
        if (fits) void refresh("list");
      }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [client, queryClient, settings?.subscriberId, done, app, unread]);

  const chosen = app ? findApp(app) : undefined;
  const unreadHere = app ? counts?.apps[app] : counts?.total;

  // The rows chosen, on this page of this folder only: choosing another
  // folder or page leaves none chosen.
  const listed = data?.notifications ?? [];
  const where = JSON.stringify(folder);
  const [selection, setSelection] = useState({
    where,
    ids: new Set<string>(),
  });
  const selected = listed
    .filter(({ id }) => selection.where === where && selection.ids.has(id))
    .map(({ id }) => id);
  const select = (ids: string[]) => setSelection({ where, ids: new Set(ids) });
  const toggle = (id: string) =>
    select(
      selected.includes(id)
        ? selected.filter((each) => each !== id)
        : [...selected, id],
    );

  async function bulk(action: (ids: string[]) => Promise<void>) {
    await action(selected);
    select([]);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  async function markAllRead() {
    if (!client) return;
    await client.markAllRead(app);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  /** Marks it read, which a plain click waits for (up to a second) before going. */
  async function open(notification: Notification) {
    if (!client || notification.read) return;
    await client.markRead(notification.id);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <div className="flex min-h-svh flex-col">
      <title>Inbox</title>
      <AppHeader label="Inbox" />
      {/* The rail starts at the line, its divider running from it down. */}
      <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
        <nav
          aria-label="Inbox folders"
          className="flex flex-col gap-4 pt-6 md:w-56 md:shrink-0 md:border-r md:py-6 md:pr-6"
        >
          {/* On a small screen, a select of the Apps with Unread beside it. */}
          <div className="flex items-center gap-2 md:flex-col md:items-stretch">
            <Select
              value={done ? doneFolder : (app ?? allApps)}
              onValueChange={(value) =>
                router.push(
                  hrefFor(
                    value === doneFolder
                      ? { done: true, page: 1 }
                      : {
                          done: false,
                          app: value === allApps ? undefined : value,
                          page: 1,
                        },
                  ),
                  { scroll: false },
                )
              }
            >
              <SelectTrigger aria-label="Folder" className="flex-1 md:hidden">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={allApps}>All Apps</SelectItem>
                {appFolders.map((each) => (
                  <SelectItem key={each.slug} value={each.slug}>
                    {each.label}
                  </SelectItem>
                ))}
                <SelectItem value={doneFolder}>Done</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="ghost"
              aria-pressed={unread}
              onClick={() =>
                router.push(
                  hrefFor({ done: false, unread: !unread, page: 1 }),
                  {
                    scroll: false,
                  },
                )
              }
              className={cn(
                "cursor-pointer justify-start gap-2 px-3",
                unread && "bg-muted font-medium",
              )}
            >
              <EnvelopeIcon
                aria-hidden
                className="size-5 text-muted-foreground"
              />
              Unread
            </Button>
          </div>
          <ul className="hidden flex-col gap-1 md:flex">
            <RailEntry
              href={hrefFor({ done: false, app: undefined, page: 1 })}
              current={!done && !app}
              icon={InboxIcon}
              label="All Apps"
              unread={counts?.total}
            />
            {appFolders.map((each) => (
              <RailEntry
                key={each.slug}
                href={hrefFor({ done: false, app: each.slug, page: 1 })}
                current={!done && app === each.slug}
                icon={each.icon}
                label={each.label}
                unread={counts?.apps[each.slug]}
              />
            ))}
            <RailEntry
              href={hrefFor({ done: true, page: 1 })}
              current={done}
              icon={ArchiveBoxIcon}
              label="Done"
              className="mt-3 border-t pt-3"
            />
          </ul>
        </nav>
        <section
          aria-label="Notifications"
          // While new Notifications arrive live, for e2e to wait on.
          data-connected={connected || undefined}
          className="flex min-w-0 flex-1 flex-col gap-4 pb-6 md:pt-6"
        >
          <p className="text-sm text-muted-foreground">
            The Inbox keeps the last 30 days.
          </p>
          {settings && (
            <div
              role="toolbar"
              aria-label="Notification actions"
              className="flex min-h-9 flex-wrap items-center gap-2 px-2"
            >
              <SelectAll
                selected={selected.length}
                of={listed.length}
                onChange={(all) =>
                  select(all ? listed.map(({ id }) => id) : [])
                }
              />
              {selected.length > 0 && done ? (
                <>
                  <span className="text-sm">{selected.length} selected</span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => bulk((ids) => client!.moveToInbox(ids))}
                  >
                    <ArrowUturnLeftIcon aria-hidden />
                    Move to Inbox
                  </Button>
                </>
              ) : selected.length > 0 ? (
                <>
                  <span className="text-sm">{selected.length} selected</span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => bulk((ids) => client!.markRead(ids))}
                  >
                    <EnvelopeOpenIcon aria-hidden />
                    Mark read
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => bulk((ids) => client!.markUnread(ids))}
                  >
                    <MarkUnreadIcon aria-hidden />
                    Mark unread
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => bulk((ids) => client!.markDone(ids))}
                  >
                    <ArchiveBoxArrowDownIcon aria-hidden />
                    Mark done
                  </Button>
                </>
              ) : (
                !done && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto cursor-pointer"
                    disabled={!unreadHere}
                    onClick={markAllRead}
                  >
                    <CheckIcon aria-hidden />
                    {chosen
                      ? `Mark all read in ${chosen.label}`
                      : "Mark all read"}
                  </Button>
                )
              )}
            </div>
          )}
          {!settings ? (
            <Empty>Notifications aren’t set up here.</Empty>
          ) : error ? (
            <p role="alert" className="text-destructive">
              Couldn’t load Notifications: {error.message}
            </p>
          ) : !data ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading Notifications…
            </p>
          ) : data.total === 0 ? (
            <Empty>
              {done
                ? "Nothing done yet"
                : unread
                  ? "You're all caught up"
                  : chosen
                    ? `Nothing from ${chosen.label} yet`
                    : "Nothing yet: Changes to the Workers and Accounts you own appear here"}
            </Empty>
          ) : (
            <>
              <ul aria-label="Notifications" className="flex flex-col">
                {data.notifications.map((notification) => (
                  <Row
                    key={notification.id}
                    notification={notification}
                    showApp={!app}
                    selected={selected.includes(notification.id)}
                    onSelect={() => toggle(notification.id)}
                    shellOrigin={shellOrigin}
                    now={now}
                    onOpen={() => open(notification)}
                  />
                ))}
              </ul>
              <Pager
                page={Math.min(page, pages)}
                pages={pages}
                href={(to) => hrefFor({ page: to })}
                renderLink={(props) => <Link scroll={false} {...props} />}
              />
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function RailEntry({
  href,
  current,
  icon: Icon,
  label,
  unread = 0,
  className,
}: {
  href: string;
  current: boolean;
  icon: React.ComponentType<React.ComponentProps<"svg">>;
  label: string;
  /** How many are unread there: no badge for none. */
  unread?: number;
  className?: string;
}) {
  return (
    <li className={className}>
      <Link
        href={href}
        scroll={false}
        aria-current={current ? "page" : undefined}
        aria-label={unread ? `${label}, ${unread} unread` : label}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted",
          current && "bg-muted font-medium",
        )}
      >
        <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <span className="flex-1">{label}</span>
        {unread > 0 && <Badge variant="secondary">{unread}</Badge>}
      </Link>
    </li>
  );
}

function Row({
  notification,
  showApp,
  selected,
  onSelect,
  shellOrigin,
  now,
  onOpen,
}: {
  notification: Notification;
  showApp: boolean;
  selected: boolean;
  onSelect: () => void;
  shellOrigin: string | undefined;
  now: number;
  onOpen: () => Promise<void>;
}) {
  const { subject, body, read, createdAt } = notification;
  const app = findApp(notification.app);
  const Icon = app?.icon ?? InboxIcon;
  return (
    <li
      className={cn(
        "flex items-center gap-3 border-b px-2 py-2.5 hover:bg-muted/50",
        selected && "bg-muted",
      )}
    >
      <Checkbox
        aria-label={`Select ${subject}`}
        checked={selected}
        onCheckedChange={onSelect}
        className="cursor-pointer"
      />
      <Icon
        aria-hidden
        className={cn(
          "size-5 shrink-0",
          read ? "text-muted-foreground" : "text-primary",
        )}
      />
      <ShellLink
        shellOrigin={shellOrigin}
        app={notification.app}
        to={notification.path}
        onOpen={onOpen}
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          shellOrigin && "cursor-pointer",
          read ? "text-muted-foreground" : "font-semibold",
        )}
      >
        <span className="truncate">{subject}</span>
        <span className="truncate text-sm">{body}</span>
      </ShellLink>
      {showApp && (
        <span className="hidden text-xs text-muted-foreground sm:inline">
          {app?.label ?? notification.app}
        </span>
      )}
      <time
        dateTime={createdAt}
        className="w-24 shrink-0 text-right text-xs text-muted-foreground"
      >
        {timeAgo(createdAt, now)}
      </time>
    </li>
  );
}

/**
 * The page's select-all: checked with every row selected, partly with
 * some. Choosing it selects every row on the page, or, with all of them
 * selected, none.
 */
function SelectAll({
  selected,
  of,
  onChange,
}: {
  selected: number;
  of: number;
  onChange: (all: boolean) => void;
}) {
  const all = of > 0 && selected === of;
  const some = selected > 0 && !all;
  return (
    <Checkbox
      aria-label="Select all on this page"
      checked={some ? "indeterminate" : all}
      disabled={of === 0}
      onCheckedChange={() => onChange(!all)}
      className="cursor-pointer disabled:cursor-default"
    />
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <EmptyState icon={BellSlashIcon}>{children}</EmptyState>;
}
