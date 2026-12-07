import { type Notification as NovuNotification, Novu } from "@novu/js";

import {
  latestCount,
  pageSize,
  type Notification,
  type NotificationsClient,
} from "./client";
import type { NotificationsSettings } from "./settings";

/**
 * Opens a User's Notifications on Novu (ADR 0020). Its session opens on the
 * first call, and its live connection on the first `onUnreadCount`. Novu's
 * "archive" is our "done", and stays in here.
 */
export function openNotifications(
  settings: NotificationsSettings,
): NotificationsClient {
  const novu = new Novu({
    applicationIdentifier: settings.applicationIdentifier,
    subscriber: settings.subscriberId,
    subscriberHash: settings.subscriberHash,
    apiUrl: settings.apiUrl,
    socketUrl: settings.socketUrl,
    // Each read is fresh: the sheet loads each time it opens.
    useCache: false,
  });

  let connected = false;
  const connectedListeners = new Set<(connected: boolean) => void>();
  const setConnected = (value: boolean) => {
    if (value === connected) return;
    connected = value;
    for (const listener of connectedListeners) listener(value);
  };
  // Neither is a socket event, so listening doesn't connect.
  const stops = [
    novu.on("socket.connect.resolved", ({ error }) => setConnected(!error)),
    novu.on("socket.disconnect.resolved", () => setConnected(false)),
  ];

  return {
    async unreadCount() {
      const count = await novu.notifications.count({
        read: false,
        archived: false,
      });
      return ok(count).count;
    },
    async latest() {
      const list = await novu.notifications.list({
        archived: false,
        limit: latestCount,
        useCache: false,
      });
      return ok(list).notifications.map(fromNovu);
    },
    async list({ page, app, unread }) {
      const filter = {
        archived: false,
        ...(unread && { read: false }),
        ...(app && { data: { app } }),
      };
      // Novu's list has no total, so a count with the same filter gives it.
      const [list, count] = await Promise.all([
        novu.notifications.list({
          ...filter,
          limit: pageSize,
          offset: (page - 1) * pageSize,
          useCache: false,
        }),
        novu.notifications.count(filter),
      ]);
      return {
        notifications: ok(list).notifications.map(fromNovu),
        total: ok(count).count,
      };
    },
    async unreadCounts(apps) {
      const unread = { read: false, archived: false };
      // One call, many filters: Novu takes up to 30.
      const { counts } = ok(
        await novu.notifications.count({
          filters: [
            unread,
            ...apps.map((app) => ({ ...unread, data: { app } })),
          ],
        }),
      );
      return {
        total: counts[0]!.count,
        apps: Object.fromEntries(
          apps.map((app, index) => [app, counts[index + 1]!.count]),
        ),
      };
    },
    async markRead(id) {
      ok(await novu.notifications.read({ notificationId: id }));
    },
    async markAllRead(app) {
      ok(await novu.notifications.readAll(app ? { data: { app } } : {}));
    },
    onUnreadCount(listener) {
      return novu.on("notifications.unread_count_changed", ({ result }) =>
        listener(result.total),
      );
    },
    onReceived(listener) {
      return novu.on("notifications.notification_received", ({ result }) =>
        listener(fromNovu(result)),
      );
    },
    connected: () => connected,
    onConnected(listener) {
      connectedListeners.add(listener);
      return () => connectedListeners.delete(listener);
    },
    close() {
      for (const stop of stops) stop();
      connectedListeners.clear();
      void novu.socket.disconnect();
    },
  };
}

function ok<T>({ data, error }: { data?: T; error?: Error }): T {
  if (error) throw error;
  return data as T;
}

function fromNovu(notification: NovuNotification): Notification {
  const data = notification.data ?? {};
  return {
    id: notification.id,
    subject: notification.subject ?? "",
    body: notification.body,
    app: typeof data.app === "string" ? data.app : "",
    path: typeof data.path === "string" ? data.path : "",
    read: notification.isRead,
    done: notification.isArchived,
    createdAt: notification.createdAt,
  };
}
