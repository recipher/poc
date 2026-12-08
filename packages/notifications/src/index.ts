import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import type {
  Channel,
  ChannelPreferences,
  NotificationsClient,
  Preferences,
} from "./client";
import { openNotifications } from "./novu";
import type { NotificationsSettings } from "./settings";

export {
  type Channel,
  type ChannelPreferences,
  type Ids,
  type Preferences,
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

/**
 * A User's Notification preferences for a workflow until they choose (ADR
 * 0032): In-app on, Email off.
 */
export const defaultPreferences: ChannelPreferences = {
  inApp: true,
  email: false,
};

/**
 * The User's Notification preferences for each App in `workflows` (each
 * App's workflow, by App), and a way to change one. `preferences` is
 * `undefined` until they load, and stays so if they fail to (`error`
 * says why). An App whose workflow Novu holds none for has the defaults.
 *
 * `updatePreference(app, channel, enabled)` shows the change at once, then
 * saves it; if saving fails, it puts it back and rejects.
 */
export function usePreferences<App extends string>(
  client: NotificationsClient | undefined,
  workflows: Readonly<Record<App, string>>,
) {
  const [loaded, setLoaded] = useState<{
    client: NotificationsClient;
    preferences?: Preferences;
    error?: Error;
  }>();

  useEffect(() => {
    if (!client) return;
    let current = true;
    client.preferences().then(
      (preferences) => {
        if (current) setLoaded({ client, preferences });
      },
      (error: Error) => {
        if (current) setLoaded({ client, error });
      },
    );
    return () => {
      current = false;
    };
  }, [client]);

  const updatePreference = useCallback(
    async (app: App, channel: Channel, enabled: boolean) => {
      if (!client) throw new Error("Notifications aren’t set up here");
      const workflow = workflows[app];
      const show = (value: boolean) =>
        setLoaded((was) =>
          was?.client === client && was.preferences
            ? {
                client,
                preferences: {
                  ...was.preferences,
                  [workflow]: {
                    ...(was.preferences[workflow] ?? defaultPreferences),
                    [channel]: value,
                  },
                },
              }
            : was,
        );
      show(enabled);
      try {
        await client.updatePreference(workflow, channel, enabled);
      } catch (error) {
        show(!enabled);
        throw error;
      }
    },
    [client, workflows],
  );

  const current = client && loaded?.client === client ? loaded : undefined;
  const byWorkflow = current?.preferences;
  return {
    preferences:
      byWorkflow &&
      (Object.fromEntries(
        Object.entries<string>(workflows).map(([app, workflow]) => [
          app,
          byWorkflow[workflow] ?? defaultPreferences,
        ]),
      ) as Record<App, ChannelPreferences>),
    error: current?.error,
    updatePreference,
  };
}

/** Whether the client's live connection is open. */
export function useConnected(client: NotificationsClient | undefined) {
  return useSyncExternalStore(
    client ? client.onConnected : subscribeToNothing,
    () => client?.connected() ?? false,
    () => false,
  );
}
