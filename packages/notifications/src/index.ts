import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import type { NotificationsClient } from "./client";
import { openNotifications } from "./novu";
import type { NotificationsSettings } from "./settings";

export {
  type Ids,
  latestCount,
  pageSize,
  type Notification,
  type NotificationsClient,
  type NotificationsFilter,
  type NotificationsPage,
  type UnreadCounts,
} from "./client";
export type { NotificationsSettings } from "./settings";

type Opened = { client: NotificationsClient; users: number };

/** The clients open in this page, by their settings, shared by every hook that asks. */
const opened = new Map<string, Opened>();

function subscribeToNothing() {
  return () => {};
}

/**
 * The signed-in User's Notifications, opened from the `settings` a server
 * made (`notificationsSettings` from `@poc/notifications/server`), and closed
 * once nothing on the page uses them. None without settings (no email, or
 * no Novu), and none on the server.
 */
export function useNotifications(
  settings: NotificationsSettings | undefined,
): NotificationsClient | undefined {
  const key = settings && JSON.stringify(settings);
  const subscribe = useCallback(
    (changed: () => void) => {
      if (!key) return () => {};
      let entry = opened.get(key);
      if (!entry) {
        entry = { client: openNotifications(JSON.parse(key)), users: 0 };
        opened.set(key, entry);
        changed();
      }
      entry.users += 1;
      const held = entry;
      return () => {
        held.users -= 1;
        if (held.users > 0) return;
        opened.delete(key);
        held.client.close();
      };
    },
    [key],
  );
  return useSyncExternalStore(
    key ? subscribe : subscribeToNothing,
    () => (key ? opened.get(key)?.client : undefined),
    () => undefined,
  );
}

/**
 * How many of the User's Notifications are unread, kept live: 0 without a
 * client, and until the count arrives.
 */
export function useUnreadCount(client: NotificationsClient | undefined) {
  const [unread, setUnread] = useState<{
    client: NotificationsClient;
    count: number;
  }>();

  useEffect(() => {
    if (!client) return;
    let current = true;
    const set = (count: number) => {
      if (current) setUnread({ client, count });
    };
    const stop = client.onUnreadCount(set);
    client.unreadCount().then(set, () => {});
    return () => {
      current = false;
      stop();
    };
  }, [client]);

  return unread && unread.client === client ? unread.count : 0;
}

/** Whether the client's live connection is open. */
export function useConnected(client: NotificationsClient | undefined) {
  return useSyncExternalStore(
    client ? client.onConnected : subscribeToNothing,
    () => client?.connected() ?? false,
    () => false,
  );
}
