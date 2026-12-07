import { BellSlashIcon, CheckIcon } from "@heroicons/react/16/solid";
import { BellIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@poc/ui/components/sheet";
import { Spinner } from "@poc/ui/components/spinner";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";

import { findApp } from "../apps";

/** How many Notifications the sheet shows at most. */
const latest = 10;

/** Where a link in the sheet goes: a Shell URL, and the window it opens in. */
export type BellLink = { href: string; target?: string };

/**
 * A Notification as the bell shows it. `href` (and `target`) is its record's
 * Shell URL; without one, the row can't be opened.
 */
export type BellNotification = {
  id: string;
  subject: string;
  body: string;
  /** The slug of the App it came from. */
  app: string;
  read: boolean;
  /** ISO 8601. */
  createdAt: string;
  href?: string;
  target?: string;
};

/**
 * A bell with Notifications behind it. `notifications` are the latest that
 * aren't done, newest first, or `undefined` while they load; `onOpen` asks
 * for them, each time the sheet opens. `onChoose` and `onViewAll` hear every
 * click that opens a row or the Inbox: on a plain click (left button, no
 * modifier keys) the sheet closes, and the handler may `preventDefault` to
 * navigate itself.
 */
export type LiveBell = {
  unread: number;
  connected: boolean;
  notifications: readonly BellNotification[] | undefined;
  inbox: BellLink;
  onOpen(): void;
  onMarkAllRead(): void;
  onChoose(
    notification: BellNotification,
    event: React.MouseEvent<HTMLAnchorElement>,
  ): void;
  onViewAll(event: React.MouseEvent<HTMLAnchorElement>): void;
};

/**
 * The header's bell: the unread count in a red badge (none at zero, "99+"
 * past 99), opening a sheet of the latest Notifications. Without `bell` (no
 * client, as in Isolation) it's drawn but inert: disabled, with no badge or
 * sheet. `data-connected` shows once its live connection is open.
 */
export function NotificationBell({ bell }: { bell?: LiveBell }) {
  const [open, setOpen] = useState(false);
  // When it last opened: the rows' times are as of then.
  const [openedAt, setOpenedAt] = useState(0);

  if (!bell) {
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        disabled
        aria-label="Notifications"
      >
        <BellIcon className="size-5" />
      </Button>
    );
  }

  const { unread, connected, onOpen } = bell;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setOpenedAt(Date.now());
        onOpen();
      }}
    >
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="relative cursor-pointer"
          aria-label={`Notifications, ${unread} unread`}
          data-connected={connected || undefined}
        >
          <BellIcon className="size-5" />
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-96 flex-col max-sm:w-full">
        <BellSheet bell={bell} now={openedAt} close={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

function BellSheet({
  bell,
  now,
  close,
}: {
  bell: LiveBell;
  now: number;
  close: () => void;
}) {
  const { unread, notifications, inbox, onMarkAllRead, onChoose, onViewAll } =
    bell;
  const shown = notifications?.slice(0, latest);
  const newOnes = shown?.filter(({ read }) => !read) ?? [];
  const earlier = shown?.filter(({ read }) => read) ?? [];

  const opening =
    (choose: (event: React.MouseEvent<HTMLAnchorElement>) => void) =>
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      choose(event);
      if (isPlainClick(event)) close();
    };
  const row = (notification: BellNotification) => (
    <li key={notification.id}>
      <NotificationRow
        notification={notification}
        now={now}
        onOpen={opening((event) => onChoose(notification, event))}
      />
    </li>
  );

  return (
    <>
      <SheetHeader className="flex-row items-center justify-between pr-12">
        <div className="flex flex-col gap-0.5">
          <SheetTitle>Notifications</SheetTitle>
          <SheetDescription>
            {unread > 0 ? `${unread} unread` : "You're all caught up"}
          </SheetDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={unread === 0}
          onClick={onMarkAllRead}
          className="cursor-pointer"
        >
          <CheckIcon className="size-4" />
          Mark all read
        </Button>
      </SheetHeader>
      <div className="flex-1 overflow-y-auto px-2">
        {!shown ? (
          <p
            role="status"
            className="flex items-center gap-2 p-2 text-muted-foreground"
          >
            <Spinner className="size-4" />
            Loading…
          </p>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-16 text-center text-muted-foreground">
            <BellSlashIcon className="size-8" />
            <p>Nothing yet. Changes to what you own appear here.</p>
          </div>
        ) : (
          <>
            {newOnes.length > 0 && (
              <Group title="New">{newOnes.map(row)}</Group>
            )}
            {earlier.length > 0 && (
              <Group title="Earlier">{earlier.map(row)}</Group>
            )}
          </>
        )}
      </div>
      <div className="border-t p-4">
        <Button asChild className="w-full">
          <a
            href={inbox.href}
            target={inbox.target}
            onClick={opening(onViewAll)}
          >
            View all in Inbox
          </a>
        </Button>
      </div>
    </>
  );
}

function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="pb-3">
      <h3
        id={id}
        className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        {title}
      </h3>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}

function NotificationRow({
  notification,
  now,
  onOpen,
}: {
  notification: BellNotification;
  now: number;
  onOpen: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const { subject, body, read, href, target, createdAt } = notification;
  const app = findApp(notification.app);
  const Icon = app?.icon ?? BellIcon;
  return (
    <a
      href={href}
      target={href ? target : undefined}
      aria-disabled={href ? undefined : true}
      role={href ? undefined : "link"}
      onClick={href ? onOpen : undefined}
      onAuxClick={href ? onOpen : undefined}
      className={cn(
        "flex w-full items-start gap-3 rounded-md p-2 text-left",
        href && "cursor-pointer hover:bg-accent",
        read && "text-muted-foreground",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0",
          read && "text-muted-foreground",
        )}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={cn("truncate", !read && "font-medium")}>
          {subject}
        </span>
        <span>{body}</span>
        <span className="text-xs text-muted-foreground">
          {app?.label ?? notification.app} · {timeAgo(createdAt, now)}
        </span>
      </span>
    </a>
  );
}

/**
 * Whether `event` is a plain click (left button, no modifier keys), which
 * closes the sheet and which a handler may take over to navigate itself.
 * Any other click that opens a link leaves for its `href` as the browser does.
 */
export function isPlainClick(event: React.MouseEvent) {
  return (
    event.type === "click" &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["week", 7 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
];

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** How long ago `iso` was, before `now`: "5 minutes ago", "yesterday", "just now". */
function timeAgo(iso: string, now: number) {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {
      return relative.format(Math.round(seconds / size), unit);
    }
  }
  return "just now";
}
