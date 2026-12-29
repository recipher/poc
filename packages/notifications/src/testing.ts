import {
  type Channel,
  type Ids,
  latestCount,
  pageSize,
  type Notification,
  type NotificationsClient,
  type NotificationsFilter,
  type Preferences,
} from "./client";

type Holdable = "preferences" | "updatePreference";

/**
 * An in-memory stand-in for a User's Notifications. Replace
 * `@poc/notifications/novu`'s `openNotifications` with one that returns
 * `client`:
 *
 * ```ts
 * vi.mock("@poc/notifications/novu", () => ({ openNotifications: () => fake.client }));
 * ```
 */
export function fakeNotifications(
  initial: Notification[] = [],
  initialPreferences: Preferences = {},
) {
  const notifications = initial.map((notification) => ({ ...notification }));
  const preferences: Preferences = Object.fromEntries(
    Object.entries(initialPreferences).map(([workflow, channels]) => [
      workflow,
      { ...channels },
    ]),
  );
  const held: Partial<Record<Holdable, Promise<void>>> = {};
  const unreadListeners = new Set<(count: number) => void>();
  const connectedListeners = new Set<(connected: boolean) => void>();
  const receivedListeners = new Set<(notification: Notification) => void>();
  let connected = false;

  const unread = () =>
    notifications.filter(({ read, done }) => !read && !done).length;
  const announce = () => {
    const count = unread();
    for (const listener of unreadListeners) listener(count);
  };
  const setConnected = (value: boolean) => {
    connected = value;
    for (const listener of connectedListeners) listener(value);
  };

  const mark = (
    call: "markRead" | "markUnread" | "markDone" | "moveToInbox",
    ids: Ids,
    change: (notification: Notification) => void,
  ) => {
    const many = typeof ids === "string" ? [ids] : [...ids];
    fake.calls[call].push(...many);
    const found = many.map((id) => {
      const notification = notifications.find((each) => each.id === id);
      if (!notification) throw new Error(`No Notification ${id}`);
      return notification;
    });
    for (const notification of found) change(notification);
    announce();
  };

  const answer = async (call: Holdable) => {
    await held[call];
    const failure = fake.failures[call];
    if (failure) throw failure;
  };

  const fake = {
    notifications,
    preferences,
    failures: {} as Partial<Record<Holdable, Error>>,
    /**
     * Holds every call to `call` until the returned function is called, to
     * inspect loading or saving states.
     */
    hold(call: Holdable) {
      let release!: () => void;
      held[call] = new Promise((resolve) => {
        release = resolve;
      });
      return () => {
        delete held[call];
        release();
      };
    },
    closed: false,
    calls: {
      list: [] as ({ page: number } & NotificationsFilter)[],
      unreadCounts: [] as string[][],
      markRead: [] as string[],
      markUnread: [] as string[],
      markDone: [] as string[],
      moveToInbox: [] as string[],
      markAllRead: [] as (string | undefined)[],
      updatePreference: [] as {
        workflow: string;
        channel: Channel;
        enabled: boolean;
      }[],
    },
    receive(notification: Notification) {
      notifications.unshift({ ...notification });
      for (const listener of receivedListeners) listener({ ...notification });
      announce();
    },
    connect() {
      setConnected(true);
    },
    disconnect() {
      setConnected(false);
    },
    client: {
      async unreadCount() {
        return unread();
      },
      async latest() {
        return notifications
          .filter(({ done }) => !done)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, latestCount)
          .map((notification) => ({ ...notification }));
      },
      async list({ page, done, app, unread }) {
        fake.calls.list.push({ page, done, app, unread });
        const listed = notifications
          .filter(
            (notification) =>
              notification.done === !!done &&
              (!app || notification.app === app) &&
              (done || !unread || !notification.read),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return {
          notifications: listed
            .slice((page - 1) * pageSize, page * pageSize)
            .map((notification) => ({ ...notification })),
          total: listed.length,
        };
      },
      async markRead(ids) {
        mark("markRead", ids, (notification) => {
          notification.read = true;
        });
      },
      async markUnread(ids) {
        // As Novu's does, it brings a done one back too.
        mark("markUnread", ids, (notification) => {
          notification.read = false;
          notification.done = false;
        });
      },
      async markDone(ids) {
        mark("markDone", ids, (notification) => {
          notification.read = true;
          notification.done = true;
        });
      },
      async moveToInbox(ids) {
        mark("moveToInbox", ids, (notification) => {
          notification.read = true;
          notification.done = false;
        });
      },
      async markAllRead(app) {
        fake.calls.markAllRead.push(app);
        for (const notification of notifications) {
          if (!app || notification.app === app) notification.read = true;
        }
        announce();
      },
      async preferences() {
        await answer("preferences");
        return Object.fromEntries(
          Object.entries(preferences).map(([workflow, channels]) => [
            workflow,
            { ...channels },
          ]),
        );
      },
      async updatePreference(workflow, channel, enabled) {
        fake.calls.updatePreference.push({ workflow, channel, enabled });
        await answer("updatePreference");
        // As Novu does, a workflow without one gets the defaults first.
        preferences[workflow] = {
          ...(preferences[workflow] ?? { inApp: true, email: false }),
          [channel]: enabled,
        };
      },
      async unreadCounts(apps) {
        fake.calls.unreadCounts.push([...apps]);
        const unreadFrom = (app: string) =>
          notifications.filter(
            (notification) =>
              notification.app === app &&
              !notification.read &&
              !notification.done,
          ).length;
        return {
          total: unread(),
          apps: Object.fromEntries(apps.map((app) => [app, unreadFrom(app)])),
        };
      },
      onUnreadCount(listener) {
        unreadListeners.add(listener);
        return () => unreadListeners.delete(listener);
      },
      onReceived(listener) {
        receivedListeners.add(listener);
        return () => receivedListeners.delete(listener);
      },
      connected: () => connected,
      onConnected(listener) {
        connectedListeners.add(listener);
        return () => connectedListeners.delete(listener);
      },
      close() {
        fake.closed = true;
        unreadListeners.clear();
        connectedListeners.clear();
        receivedListeners.clear();
      },
    } satisfies NotificationsClient,
  };
  return fake;
}

export function aNotification(overrides: Partial<Notification> = {}) {
  return {
    id: "n1",
    subject: "Acme Ltd",
    body: "Bob Okafor changed Plan and Seats.",
    app: "account",
    path: "/accounts/1/changes",
    read: false,
    done: false,
    createdAt: "2026-12-07T10:00:00.000Z",
    ...overrides,
  } satisfies Notification;
}
