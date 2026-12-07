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
import { useRef, useState } from "react";
import { useNavigate } from "react-router";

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
 */
export function useBell(
  settings: NotificationsSettings | undefined,
  shellUrl: string | undefined,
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

  if (!client) return undefined;

  const link = (to: string): BellLink =>
    shellUrl
      ? { href: new URL(to, shellUrl).href, target: "_top" }
      : { href: to };

  const toBell = (notification: Notification): BellNotification => {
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
      ...(to && link(to)),
    };
  };

  const load = () => {
    const load = ++loads.current;
    setLatest(undefined);
    client.latest().then(
      (notifications) => {
        if (load === loads.current) {
          setLatest({ client, notifications: notifications.map(toBell) });
        }
      },
      // Left loading: the next opening tries again.
      () => {},
    );
  };

  // In place, as a sidebar click does, unless Bridged: then the link leaves
  // for the Shell URL in the whole window by itself.
  const follow = (
    href: string | undefined,
    event: React.MouseEvent<HTMLAnchorElement>,
  ) => {
    if (!href || shellUrl || !isPlainClick(event)) return;
    event.preventDefault();
    void navigate(href);
  };

  return {
    unread,
    connected,
    notifications: latest?.client === client ? latest.notifications : undefined,
    inbox: link("/inbox"),
    onOpen: load,
    onMarkAllRead() {
      client.markAllRead().then(load, () => {});
    },
    onChoose(notification, event) {
      client.markRead(notification.id).catch(() => {});
      follow(notification.href, event);
    },
    onViewAll(event) {
      follow("/inbox", event);
    },
  };
}
