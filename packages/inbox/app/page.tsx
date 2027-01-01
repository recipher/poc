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
import { ShellLink } from "@poc/frame/next";
import {
  type Notification,
  pageSize,
  useConnected,
  useNotifications,
} from "@poc/notifications";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Count } from "@poc/ui/components/count";
import { Moment } from "@poc/ui/components/moment";
import { Pager } from "@poc/ui/components/pager";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Skeleton } from "@poc/ui/components/skeleton";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { aroundControl, focusNearest } from "@poc/ui/lib/focus";
import type { Noun } from "@poc/ui/lib/noun";
import { cn } from "@poc/ui/lib/utils";
import {
  CouldntLoad,
  EmptyState,
  NothingYet,
} from "@poc/ui/patterns/empty-state";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { useInboxSetup } from "./components/inbox-setup";
import {
  appFoldersFor,
  type Folder,
  folderFrom,
  folderHref,
  folderKey,
} from "./lib/folder";

/** The small-screen select's values for All Apps and Done, which no App's slug is. */
const allApps = "all";
const doneFolder = "done";

const noun: Noun = {
  one: "Notification",
  many: "Notifications",
  a: "a",
  it: "it",
};

/** What the rows can be marked, by the client's call, and how a toast says it. */
const marks = {
  markRead: { icon: EnvelopeOpenIcon, label: "Mark read", toast: "read" },
  markUnread: { icon: MarkUnreadIcon, label: "Mark unread", toast: "unread" },
  markDone: {
    icon: ArchiveBoxArrowDownIcon,
    label: "Mark done",
    toast: "done",
  },
} as const;

export default function InboxPage() {
  const { settings, shellOrigin, visibleApps } = useInboxSetup();
  const appFolders = appFoldersFor(visibleApps);
  const client = useNotifications(settings);
  const connected = useConnected(client);
  const search = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const folder = folderFrom(search, appFolders);
  const { done, app, unread, page } = folder;
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["notifications", settings?.subscriberId, "list", folder],
    queryFn: () => client!.list(done ? { page, done } : { page, app, unread }),
    enabled: !!client,
    placeholderData: keepPreviousData,
  });
  const { isFetching, isPlaceholderData, refetch } = list;
  // This folder's rows failed to load, and still have none while it tries again:
  // the query forgets its error then, and would show the folder before's.
  const failed = list.errorUpdateCount > 0 && (!list.data || isPlaceholderData);
  const data = failed ? undefined : list.data;
  const { error } = list;
  useEffect(() => {
    if (error) console.error(error);
  }, [error]);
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

  // The folder whose rows are on show: the one before, until this one's come.
  const [answered, setAnswered] = useState(folder);
  if (data && !isPlaceholderData && folderKey(answered) !== folderKey(folder)) {
    setAnswered(folder);
  }
  const shown = isPlaceholderData && !failed ? answered : folder;
  const shownWhere = folderKey(shown);

  const lastPage =
    data && !isPlaceholderData && page > pages
      ? hrefFor({ page: pages })
      : undefined;
  useEffect(() => {
    if (lastPage) router.replace(lastPage, { scroll: false });
  }, [lastPage, router]);

  // Live: the counts and the list follow every change to what's unread
  // (marks made elsewhere, the bell's and toasts' included, which would
  // leave the rows stale), and the list each arrival that fits it.
  useEffect(() => {
    if (!client) return;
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
  const shownApp = shown.app ? findApp(shown.app) : undefined;
  const unreadHere = app ? counts?.apps[app] : counts?.total;

  const listed = data?.notifications ?? [];
  const [selection, setSelection] = useState({
    where: shownWhere,
    ids: new Set<string>(),
  });
  const selected = listed
    .filter(({ id }) => selection.where === shownWhere && selection.ids.has(id))
    .map(({ id }) => id);
  const select = (ids: string[]) =>
    setSelection({ where: shownWhere, ids: new Set(ids) });
  const toggle = (id: string) =>
    select(
      selected.includes(id)
        ? selected.filter((each) => each !== id)
        : [...selected, id],
    );

  const [saving, setSaving] = useState(false);

  /** Runs what a button in the toolbar does, and says how it went. */
  async function save(
    button: HTMLElement,
    act: () => Promise<void>,
    { saved, failed }: { saved: string; failed: string },
  ) {
    const around = aroundControl(button);
    setSaving(true);
    let worked = false;
    try {
      await act();
      worked = true;
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toastSuccess(saved);
    } catch (error) {
      console.error(error);
      toastError(failed);
    }
    flushSync(() => {
      setSaving(false);
      if (worked) select([]);
    });
    // The button may have gone with the selection.
    focusNearest(around);
  }

  const these = `${selected.length} ${selected.length === 1 ? noun.one : noun.many}`;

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
      <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
        <nav
          aria-label="Inbox folders"
          className="flex flex-col gap-4 pt-6 md:w-56 md:shrink-0 md:border-r md:py-6 md:pr-6"
        >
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
          // Takes focus once the button that had it has gone.
          tabIndex={-1}
          // While new Notifications arrive live, for e2e to wait on.
          data-connected={connected || undefined}
          className="flex min-w-0 flex-1 flex-col gap-4 pb-6 outline-none md:pt-6"
        >
          <p className="text-sm text-muted-foreground">
            The Inbox keeps the last 90 days.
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
              {selected.length > 0 ? (
                <>
                  <span className="text-sm">{selected.length} selected</span>
                  {shown.done ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="cursor-pointer"
                      disabled={saving}
                      onClick={(event) =>
                        save(
                          event.currentTarget,
                          () => client!.moveToInbox(selected),
                          {
                            saved: `Moved ${these} to the Inbox`,
                            failed: `Couldn’t move ${these} to the Inbox. Try again.`,
                          },
                        )
                      }
                    >
                      <ArrowUturnLeftIcon aria-hidden />
                      Move to Inbox
                    </Button>
                  ) : (
                    (["markRead", "markUnread", "markDone"] as const).map(
                      (mark) => {
                        const { icon: Icon, label, toast } = marks[mark];
                        return (
                          <Button
                            key={mark}
                            variant="outline"
                            size="sm"
                            className="cursor-pointer"
                            disabled={saving}
                            onClick={(event) =>
                              save(
                                event.currentTarget,
                                () => client![mark](selected),
                                {
                                  saved: `Marked ${these} ${toast}`,
                                  failed: `Couldn’t mark ${these} ${toast}. Try again.`,
                                },
                              )
                            }
                          >
                            <Icon aria-hidden />
                            {label}
                          </Button>
                        );
                      },
                    )
                  )}
                </>
              ) : (
                !done && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto cursor-pointer"
                    disabled={!unreadHere || saving}
                    onClick={(event) =>
                      save(
                        event.currentTarget,
                        () => client!.markAllRead(app),
                        {
                          saved: chosen
                            ? `Marked all read in ${chosen.label}`
                            : "Marked all read",
                          failed: "Couldn’t mark them all read. Try again.",
                        },
                      )
                    }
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
            <EmptyState icon={BellSlashIcon}>
              Notifications aren’t set up here.
            </EmptyState>
          ) : failed ? (
            <CouldntLoad
              noun={noun}
              retrying={isFetching}
              onRetry={() => void refetch()}
            />
          ) : (
            <WhileLoading
              loading={!data || isPlaceholderData}
              label={noun.many}
              placeholder={data ? undefined : <GreyRows />}
              className="flex flex-col gap-4"
            >
              {data && data.total === 0 ? (
                shown.done ? (
                  <NothingYet
                    icon={BellSlashIcon}
                    noun={{ ...noun, many: `${noun.many} marked done` }}
                  />
                ) : shown.unread ? (
                  <EmptyState icon={BellSlashIcon}>
                    You’re all caught up
                  </EmptyState>
                ) : shownApp ? (
                  <NothingYet
                    icon={BellSlashIcon}
                    noun={{
                      ...noun,
                      many: `${noun.many} from ${shownApp.label}`,
                    }}
                  />
                ) : (
                  <NothingYet
                    icon={BellSlashIcon}
                    noun={noun}
                    line="Changes to the Workers and Accounts you own appear here."
                  />
                )
              ) : (
                data && (
                  <>
                    <ul aria-label="Notifications" className="flex flex-col">
                      {data.notifications.map((notification) => (
                        <Row
                          key={notification.id}
                          notification={notification}
                          showApp={!shown.app}
                          selected={selected.includes(notification.id)}
                          onSelect={() => toggle(notification.id)}
                          shellOrigin={shellOrigin}
                          now={now}
                          onOpen={() => open(notification)}
                        />
                      ))}
                    </ul>
                    <Pager
                      page={Math.min(shown.page, pages)}
                      pages={pages}
                      size={pageSize}
                      total={data.total}
                      href={(to) => hrefFor({ page: to })}
                      renderLink={(props) => <Link scroll={false} {...props} />}
                    />
                  </>
                )
              )}
            </WhileLoading>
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
        <Count of={unread} />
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
          read ? "text-muted-foreground" : "text-unread",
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
      <Moment
        at={createdAt}
        show="ago"
        now={now}
        className="w-24 shrink-0 text-right text-xs text-muted-foreground"
      />
    </li>
  );
}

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

/** In the shape of the rows, until the first have loaded. */
function GreyRows() {
  return (
    <div className="flex flex-col">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center gap-3 border-b px-2 py-2.5">
          <Skeleton className="size-5 shrink-0" />
          <div className="flex flex-1 flex-col gap-2 py-1">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3.5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
