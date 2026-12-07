import { findApp } from "@poc/chrome/apps";
import {
  type BellLink,
  type BellNotification,
  isPlainClick,
  type LiveBell,
} from "@poc/chrome/components/notification-bell";
import { isNavigateMessage, navigateMessage } from "@poc/frame/message";
import { shellPath } from "@poc/frame/shell";
import {
  type Notification,
  type NotificationsClient,
  type NotificationsSettings,
  useConnected,
  useNotifications,
  useUnreadCount,
} from "@poc/notifications";
import { toastNotice } from "@poc/ui/components/sonner";
import { createElement, useEffect, useRef, useState } from "react";
import { type NavigateFunction, useNavigate } from "react-router";

import { NotificationToast } from "../components/notification-toast";

/**
 * The header's live bell for the User whose Notifications `settings` open,
 * or none (an inert bell) without settings. The badge stays live; the sheet
 * loads the latest each time it opens.
 *
 * Choosing a row marks it read without waiting and goes to its record's
 * Shell URL as a sidebar click does: in place or, given `shellUrl` (in a
 * Bridged Shell), in the whole window. The row's `{ app, path }` is checked
 * as a `poc:navigate` request is, so a row for an App the Shell doesn't have,
 * or a path that isn't this site's, can't be opened.
 *
 * Given `toasts`, each Notification that arrives while the tab is visible
 * shows in a toast (in the page's Toaster) that opens as its row does. One
 * heard while the tab is hidden shows none, then or later: the badge catches
 * up instead.
 */
export function useBell(
  settings: NotificationsSettings | undefined,
  { shellUrl, toasts }: { shellUrl?: string; toasts: boolean },
): LiveBell | undefined {
  const client = useNotifications(settings);
  const unread = useUnreadCount(client);
  const connected = useConnected(client);
  const navigate = useNavigate();
  const [latest, setLatest] = useState<{
    client: NotificationsClient;
    notifications: BellNotification[];
  }>();
  const loads = useRef(0);

  useEffect(() => {
    if (!client || !toasts) return;
    return client.onReceived((notification) => {
      if (document.visibilityState === "hidden") return;
      const row = toBell(notification, shellUrl);
      toastNotice(
        createElement(NotificationToast, {
          notification: row,
          onOpen: (event) => choose(client, row, event, shellUrl, navigate),
        }),
      );
    });
  }, [client, toasts, shellUrl, navigate]);

  if (!client) return undefined;

  const load = () => {
    const load = ++loads.current;
    setLatest(undefined);
    client.latest().then(
      (notifications) => {
        if (load === loads.current) {
          setLatest({
            client,
            notifications: notifications.map((notification) =>
              toBell(notification, shellUrl),
            ),
          });
        }
      },
      // Left loading: the next opening tries again.
      () => {},
    );
  };

  return {
    unread,
    connected,
    notifications: latest?.client === client ? latest.notifications : undefined,
    inbox: link("/inbox", shellUrl),
    onOpen: load,
    onMarkAllRead() {
      client.markAllRead().then(load, () => {});
    },
    onChoose(notification, event) {
      choose(client, notification, event, shellUrl, navigate);
    },
    onViewAll(event) {
      follow("/inbox", event, shellUrl, navigate);
    },
  };
}

function link(to: string, shellUrl: string | undefined): BellLink {
  return shellUrl
    ? { href: new URL(to, shellUrl).href, target: "_top" }
    : { href: to };
}

function toBell(
  notification: Notification,
  shellUrl: string | undefined,
): BellNotification {
  const message = navigateMessage(notification.app, notification.path);
  const to =
    findApp(message.slug) && isNavigateMessage(message)
      ? shellPath(message.slug, message)
      : undefined;
  return {
    id: notification.id,
    subject: notification.subject,
    body: notification.body,
    app: notification.app,
    read: notification.read,
    createdAt: notification.createdAt,
    ...(to && link(to, shellUrl)),
  };
}

/** Opening a row (or a toast): mark it read without waiting, and follow it. */
function choose(
  client: NotificationsClient,
  notification: BellNotification,
  event: React.MouseEvent<HTMLAnchorElement>,
  shellUrl: string | undefined,
  navigate: NavigateFunction,
) {
  client.markRead(notification.id).catch(() => {});
  follow(notification.href, event, shellUrl, navigate);
}

// In place, as a sidebar click does, unless Bridged: then the link leaves
// for the Shell URL in the whole window by itself.
function follow(
  href: string | undefined,
  event: React.MouseEvent<HTMLAnchorElement>,
  shellUrl: string | undefined,
  navigate: NavigateFunction,
) {
  if (!href || shellUrl || !isPlainClick(event)) return;
  event.preventDefault();
  void navigate(href);
}
