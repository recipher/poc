import { findApp } from "@poc/chrome/apps";
import type {
  BellLink,
  BellNotification,
  LiveBell,
} from "@poc/chrome/components/notification-bell";
import { isPlainClick } from "@poc/frame/click";
import {
  isNavigateMessage,
  type NavigateMessage,
  navigateMessage,
} from "@poc/frame/message";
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
import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type NavigateFunction, useNavigate } from "react-router";

import { NotificationToast } from "../components/notification-toast";

/**
 * A Bridged Shell's way out (ADR 0002): the Shell URLs' base, and the
 * origin of the Bridge framing this Shell (the current App's), which
 * leaves for a Shell URL when asked with a Navigation request.
 */
export interface Bridge {
  shellUrl: string;
  origin: string;
}

export function useBell(
  settings: NotificationsSettings | undefined,
  { bridge, toasts }: { bridge?: Bridge; toasts: boolean },
): LiveBell | undefined {
  const client = useNotifications(settings);
  const unread = useUnreadCount(client);
  const connected = useConnected(client);
  const navigate = useNavigate();
  const { shellUrl, origin } = bridge ?? {};
  const way = useMemo(
    () =>
      shellNavigation(
        shellUrl && origin ? { shellUrl, origin } : undefined,
        navigate,
      ),
    [shellUrl, origin, navigate],
  );
  const [latest, setLatest] = useState<{
    client: NotificationsClient;
    rows: Row[];
    loadedAt: number;
  }>();
  const [sheetOpen, setSheetOpen] = useState(false);
  const loads = useRef(0);

  // Loads the latest for the sheet: afresh (showing them loading) as it
  // opens, or over those showing as they change while it's open.
  const load = useCallback(
    (afresh: boolean) => {
      if (!client) return;
      const load = ++loads.current;
      if (afresh) setLatest(undefined);
      client.latest().then(
        (notifications) => {
          if (load === loads.current) {
            setLatest({
              client,
              rows: notifications.map((notification) =>
                toRow(notification, way),
              ),
              loadedAt: Date.now(),
            });
          }
        },
        // Left as it was: the next change or opening tries again.
        () => {},
      );
    },
    [client, way],
  );

  // While the sheet's open, any change to the count (an arrival, or a read
  // anywhere) reloads it, so it stays live as the badge does.
  useEffect(() => {
    if (!client || !sheetOpen) return;
    return client.onUnreadCount(() => load(false));
  }, [client, sheetOpen, load]);

  useEffect(() => {
    if (!client || !toasts) return;
    return client.onReceived((notification) => {
      if (document.visibilityState === "hidden") return;
      const row = toRow(notification, way);
      toastNotice(
        createElement(NotificationToast, {
          notification: row.notification,
          onOpen: (event) => open(client, row, event, way),
        }),
      );
    });
  }, [client, toasts, way]);

  if (!client) return undefined;

  const current = latest?.client === client ? latest : undefined;
  const rows = current?.rows;

  return {
    unread,
    connected,
    notifications: rows?.map(({ notification }) => notification),
    loadedAt: current?.loadedAt ?? 0,
    inbox: way.link(inbox),
    onOpen() {
      setSheetOpen(true);
      load(true);
    },
    onClose() {
      setSheetOpen(false);
    },
    onMarkAllRead() {
      client.markAllRead().then(
        () => load(false),
        () => {},
      );
    },
    onChoose(notification, event) {
      const row = rows?.find((row) => row.notification.id === notification.id);
      if (row) open(client, row, event, way);
    },
    onViewAll(event) {
      way.follow(inbox, event);
    },
  };
}

const inbox = navigateMessage("inbox", "/");

interface Row {
  notification: BellNotification;
  to?: NavigateMessage;
}

interface ShellNavigation {
  link(to: NavigateMessage): BellLink;
  follow(to: NavigateMessage, event: React.MouseEvent<HTMLAnchorElement>): void;
}

function shellNavigation(
  bridge: Bridge | undefined,
  navigate: NavigateFunction,
): ShellNavigation {
  return {
    link(to) {
      const path = shellPath(to.slug, to);
      return bridge
        ? { href: new URL(path, bridge.shellUrl).href, target: "_top" }
        : { href: path };
    },
    follow(to, event) {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      if (bridge) window.parent.postMessage(to, bridge.origin);
      else void navigate(shellPath(to.slug, to));
    },
  };
}

function toRow(notification: Notification, way: ShellNavigation): Row {
  const message = navigateMessage(notification.app, notification.path);
  const to =
    findApp(message.slug) && isNavigateMessage(message) ? message : undefined;
  return {
    notification: {
      id: notification.id,
      subject: notification.subject,
      body: notification.body,
      app: notification.app,
      read: notification.read,
      createdAt: notification.createdAt,
      ...(to && { link: way.link(to) }),
    },
    to,
  };
}

function open(
  client: NotificationsClient,
  { notification, to }: Row,
  event: React.MouseEvent<HTMLAnchorElement>,
  way: ShellNavigation,
) {
  client.markRead(notification.id).catch(() => {});
  if (to) way.follow(to, event);
}
