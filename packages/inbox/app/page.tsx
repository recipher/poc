"use client";

import { BellSlashIcon } from "@heroicons/react/16/solid";
import { InboxIcon } from "@heroicons/react/20/solid";
import { findApp } from "@poc/chrome/apps";
import { timeAgo } from "@poc/chrome/time-ago";
import { ShellLink } from "@poc/frame/next";
import {
  type Notification,
  pageSize,
  useNotifications,
} from "@poc/notifications";
import { Pager } from "@poc/ui/components/pager";
import { cn } from "@poc/ui/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useInboxSetup } from "./components/inbox-setup";

/** The page in the address (`?page=`), from 1: the first unless it says. */
function pageFrom(search: URLSearchParams) {
  const page = Number(search.get("page"));
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/**
 * The Inbox: every Notification the User has that isn't done, from every
 * App, newest first, `pageSize` to a page, the page in the address. A row
 * opens its record in its App in the Shell, marking it read first; in
 * Isolation, with no Shell to go to, rows are disabled links. A page past
 * the end shows the last.
 */
export default function InboxPage() {
  const { settings, shellOrigin } = useInboxSetup();
  const client = useNotifications(settings);
  const search = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const page = pageFrom(search);
  const queryClient = useQueryClient();
  const queryKey = ["notifications", settings?.subscriberId, page];
  const { data, error } = useQuery({
    queryKey,
    queryFn: () => client!.list({ page }),
    enabled: !!client,
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  // When the page was drawn: the rows' times are as of then.
  const [now] = useState(() => Date.now());

  const hrefFor = (to: number) => {
    const params = new URLSearchParams(search);
    if (to === 1) params.delete("page");
    else params.set("page", String(to));
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const lastPage = data && page > pages ? hrefFor(pages) : undefined;
  useEffect(() => {
    if (lastPage) router.replace(lastPage, { scroll: false });
  }, [lastPage, router]);

  /** Marks it read, which a plain click waits for (up to a second) before going. */
  async function open(notification: Notification) {
    if (!client || notification.read) return;
    await client.markRead(notification.id);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <main className="flex min-h-svh flex-col gap-4 p-6">
      <title>Inbox</title>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Inbox</h1>
        <p className="text-sm text-muted-foreground">
          The Inbox keeps the last 30 days.
        </p>
      </header>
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
          Nothing yet: Changes to the Workers and Accounts you own appear here
        </Empty>
      ) : (
        <>
          <ul aria-label="Notifications" className="flex flex-col">
            {data.notifications.map((notification) => (
              <Row
                key={notification.id}
                notification={notification}
                shellOrigin={shellOrigin}
                now={now}
                onOpen={() => open(notification)}
              />
            ))}
          </ul>
          <Pager
            page={Math.min(page, pages)}
            pages={pages}
            href={hrefFor}
            renderLink={(props) => <Link scroll={false} {...props} />}
          />
        </>
      )}
    </main>
  );
}

function Row({
  notification,
  shellOrigin,
  now,
  onOpen,
}: {
  notification: Notification;
  shellOrigin: string | undefined;
  now: number;
  onOpen: () => Promise<void>;
}) {
  const { subject, body, read, createdAt } = notification;
  const app = findApp(notification.app);
  const Icon = app?.icon ?? InboxIcon;
  return (
    <li className="flex items-center gap-3 border-b px-2 py-2.5 hover:bg-muted/50">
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
      <span className="hidden text-xs text-muted-foreground sm:inline">
        {app?.label ?? notification.app}
      </span>
      <time
        dateTime={createdAt}
        className="w-24 shrink-0 text-right text-xs text-muted-foreground"
      >
        {timeAgo(createdAt, now)}
      </time>
    </li>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
      <BellSlashIcon aria-hidden className="size-8" />
      <p>{children}</p>
    </div>
  );
}
