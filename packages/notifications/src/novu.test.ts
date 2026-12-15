import { PreferenceLevel } from "@novu/js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { latestCount, pageSize, type Notification } from "./client";
import { openNotifications } from "./novu";
import type { NotificationsSettings } from "./settings";

/** What `@novu/js`' `Novu` was made with, and what it does, scripted per test. */
const novu = vi.hoisted(() => {
  type Handler = (payload: never) => void;
  const answer = <T>(data: T) => Promise.resolve({ data });
  const state = {
    options: undefined as unknown,
    handlers: new Map<string, Set<Handler>>(),
    notifications: {
      count: vi.fn(),
      list: vi.fn(),
      read: vi.fn(() => answer(undefined)),
      unread: vi.fn(() => answer(undefined)),
      archive: vi.fn(() => answer(undefined)),
      unarchive: vi.fn(() => answer(undefined)),
      readAll: vi.fn(() => answer(undefined)),
    },
    preferences: { list: vi.fn(), update: vi.fn(() => answer(undefined)) },
    socket: { disconnect: vi.fn(() => Promise.resolve()) },
    /** Calls every handler of `event` with `payload`, as Novu does. */
    emit(event: string, payload: unknown) {
      for (const handler of state.handlers.get(event) ?? []) {
        (handler as (payload: unknown) => void)(payload);
      }
    },
    listening(event: string) {
      return state.handlers.get(event)?.size ?? 0;
    },
  };
  return state;
});

vi.mock("@novu/js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@novu/js")>();
  class Novu {
    notifications = novu.notifications;
    preferences = novu.preferences;
    socket = novu.socket;
    constructor(options: unknown) {
      novu.options = options;
    }
    on(event: string, handler: (payload: never) => void) {
      const handlers = novu.handlers.get(event) ?? new Set();
      handlers.add(handler);
      novu.handlers.set(event, handlers);
      return () => handlers.delete(handler);
    }
  }
  return { ...actual, Novu };
});

const settings: NotificationsSettings = {
  subscriberId: "ada@example.com",
  subscriberHash: "hash",
  applicationIdentifier: "app-id",
  apiUrl: "https://api.novu.test",
  socketUrl: "wss://ws.novu.test",
};

const failure = new Error("Novu said no");
const ok = <T>(data: T) => ({ data });

/** A Notification as `@novu/js` gives it, with only the fields we read. */
function novuNotification(overrides: Record<string, unknown> = {}) {
  return {
    id: "n1",
    subject: "Acme Ltd",
    body: "Bob changed Plan.",
    data: { app: "account", path: "/accounts/1/changes" },
    isRead: false,
    isArchived: false,
    createdAt: "2026-12-07T10:00:00.000Z",
    ...overrides,
  };
}

const ours: Notification = {
  id: "n1",
  subject: "Acme Ltd",
  body: "Bob changed Plan.",
  app: "account",
  path: "/accounts/1/changes",
  read: false,
  done: false,
  createdAt: "2026-12-07T10:00:00.000Z",
};

afterEach(() => {
  vi.clearAllMocks();
  novu.handlers.clear();
});

describe("openNotifications", () => {
  it("opens Novu for the User with the server's settings, never caching a read", () => {
    openNotifications(settings);

    expect(novu.options).toEqual({
      applicationIdentifier: "app-id",
      subscriber: "ada@example.com",
      subscriberHash: "hash",
      apiUrl: "https://api.novu.test",
      socketUrl: "wss://ws.novu.test",
      useCache: false,
    });
  });

  describe("unreadCount", () => {
    it("counts those unread and not done", async () => {
      novu.notifications.count.mockResolvedValue(ok({ count: 3 }));

      expect(await openNotifications(settings).unreadCount()).toBe(3);
      expect(novu.notifications.count).toHaveBeenCalledWith({
        read: false,
        archived: false,
      });
    });

    it("rejects with Novu's error", async () => {
      novu.notifications.count.mockResolvedValue({ error: failure });

      await expect(openNotifications(settings).unreadCount()).rejects.toBe(
        failure,
      );
    });
  });

  describe("latest", () => {
    it("lists the latest not done, fresh, as our Notifications", async () => {
      novu.notifications.list.mockResolvedValue(
        ok({ notifications: [novuNotification()] }),
      );

      expect(await openNotifications(settings).latest()).toEqual([ours]);
      expect(novu.notifications.list).toHaveBeenCalledWith({
        archived: false,
        limit: latestCount,
        useCache: false,
      });
    });

    it("reads a done one as done and read, and gives a missing subject, App or path as empty", async () => {
      novu.notifications.list.mockResolvedValue(
        ok({
          notifications: [
            novuNotification({
              subject: undefined,
              data: { app: 7 },
              isRead: true,
              isArchived: true,
            }),
            novuNotification({ id: "n2", data: undefined }),
          ],
        }),
      );

      expect(await openNotifications(settings).latest()).toEqual([
        { ...ours, subject: "", app: "", path: "", read: true, done: true },
        { ...ours, id: "n2", app: "", path: "" },
      ]);
    });
  });

  describe("list", () => {
    it("lists a page of those not done, counting them with the same filter", async () => {
      novu.notifications.list.mockResolvedValue(
        ok({ notifications: [novuNotification()] }),
      );
      novu.notifications.count.mockResolvedValue(ok({ count: 23 }));

      expect(await openNotifications(settings).list({ page: 3 })).toEqual({
        notifications: [ours],
        total: 23,
      });
      expect(novu.notifications.list).toHaveBeenCalledWith({
        archived: false,
        limit: pageSize,
        offset: 2 * pageSize,
        useCache: false,
      });
      expect(novu.notifications.count).toHaveBeenCalledWith({
        archived: false,
      });
    });

    it("filters by App and unread", async () => {
      novu.notifications.list.mockResolvedValue(ok({ notifications: [] }));
      novu.notifications.count.mockResolvedValue(ok({ count: 0 }));

      await openNotifications(settings).list({
        page: 1,
        app: "worker",
        unread: true,
      });

      const filter = { archived: false, read: false, data: { app: "worker" } };
      expect(novu.notifications.list).toHaveBeenCalledWith({
        ...filter,
        limit: pageSize,
        offset: 0,
        useCache: false,
      });
      expect(novu.notifications.count).toHaveBeenCalledWith(filter);
    });

    it("ignores unread for those done, which Novu refuses and which are read anyway", async () => {
      novu.notifications.list.mockResolvedValue(ok({ notifications: [] }));
      novu.notifications.count.mockResolvedValue(ok({ count: 0 }));

      await openNotifications(settings).list({
        page: 1,
        done: true,
        unread: true,
      });

      expect(novu.notifications.count).toHaveBeenCalledWith({
        archived: true,
      });
    });

    it("rejects if the count fails", async () => {
      novu.notifications.list.mockResolvedValue(ok({ notifications: [] }));
      novu.notifications.count.mockResolvedValue({ error: failure });

      await expect(openNotifications(settings).list({ page: 1 })).rejects.toBe(
        failure,
      );
    });
  });

  describe("unreadCounts", () => {
    it("counts unread in all and for each App, in one call", async () => {
      novu.notifications.count.mockResolvedValue(
        ok({ counts: [{ count: 5 }, { count: 2 }, { count: 0 }] }),
      );

      expect(
        await openNotifications(settings).unreadCounts(["account", "worker"]),
      ).toEqual({ total: 5, apps: { account: 2, worker: 0 } });
      const unread = { read: false, archived: false };
      expect(novu.notifications.count).toHaveBeenCalledOnce();
      expect(novu.notifications.count).toHaveBeenCalledWith({
        filters: [
          unread,
          { ...unread, data: { app: "account" } },
          { ...unread, data: { app: "worker" } },
        ],
      });
    });
  });

  describe("marking", () => {
    it.each([
      ["markRead", "read"],
      ["markUnread", "unread"],
      ["markDone", "archive"],
      ["moveToInbox", "unarchive"],
    ] as const)(
      "%s marks one Notification with Novu's %s",
      async (ours, theirs) => {
        await openNotifications(settings)[ours]("n1");

        expect(novu.notifications[theirs]).toHaveBeenCalledExactlyOnceWith({
          notificationId: "n1",
        });
      },
    );

    it("marks many with a call each, all at once", async () => {
      await openNotifications(settings).markDone(["n1", "n2", "n3"]);

      expect(novu.notifications.archive.mock.calls).toEqual([
        [{ notificationId: "n1" }],
        [{ notificationId: "n2" }],
        [{ notificationId: "n3" }],
      ]);
    });

    it("rejects if any of them fails", async () => {
      novu.notifications.read
        .mockResolvedValueOnce(ok(undefined))
        .mockResolvedValueOnce({ error: failure } as never);

      await expect(
        openNotifications(settings).markRead(["n1", "n2"]),
      ).rejects.toBe(failure);
    });

    it("marks every Notification read, or every one from an App", async () => {
      const client = openNotifications(settings);

      await client.markAllRead();
      await client.markAllRead("worker");

      expect(novu.notifications.readAll.mock.calls).toEqual([
        [{}],
        [{ data: { app: "worker" } }],
      ]);
    });

    it("rejects when marking every one fails", async () => {
      novu.notifications.readAll.mockResolvedValue({ error: failure } as never);

      await expect(openNotifications(settings).markAllRead()).rejects.toBe(
        failure,
      );
    });
  });

  describe("preferences", () => {
    it("gives each workflow's that isn't critical, by its identifier, a Channel it has no step for off", async () => {
      novu.preferences.list.mockResolvedValue(
        ok([
          {
            level: PreferenceLevel.GLOBAL,
            channels: { in_app: true, email: true },
          },
          {
            level: PreferenceLevel.TEMPLATE,
            workflow: { identifier: "worker-changed", critical: false },
            channels: { in_app: true, email: true },
          },
          {
            level: PreferenceLevel.TEMPLATE,
            workflow: { identifier: "account-changed", critical: false },
            channels: { in_app: false },
          },
          {
            level: PreferenceLevel.TEMPLATE,
            workflow: { identifier: "security", critical: true },
            channels: { in_app: true, email: true },
          },
          {
            level: PreferenceLevel.TEMPLATE,
            channels: { in_app: true },
          },
        ]),
      );

      expect(await openNotifications(settings).preferences()).toEqual({
        "worker-changed": { inApp: true, email: true },
        "account-changed": { inApp: false, email: false },
      });
    });

    it("rejects with Novu's error", async () => {
      novu.preferences.list.mockResolvedValue({ error: failure });

      await expect(openNotifications(settings).preferences()).rejects.toBe(
        failure,
      );
    });

    it.each([
      ["inApp", "in_app"],
      ["email", "email"],
    ] as const)(
      "turns %s on or off for a workflow as Novu's %s",
      async (channel, novuChannel) => {
        await openNotifications(settings).updatePreference(
          "worker-changed",
          channel,
          false,
        );

        expect(novu.preferences.update).toHaveBeenCalledWith({
          workflowId: "worker-changed",
          channels: { [novuChannel]: false },
        });
      },
    );

    it("rejects when saving fails", async () => {
      novu.preferences.update.mockResolvedValue({ error: failure } as never);

      await expect(
        openNotifications(settings).updatePreference(
          "worker-changed",
          "email",
          true,
        ),
      ).rejects.toBe(failure);
    });
  });

  describe("live", () => {
    it("tells a listener the unread count as it changes, until stopped", () => {
      const client = openNotifications(settings);
      const listener = vi.fn();

      const stop = client.onUnreadCount(listener);
      novu.emit("notifications.unread_count_changed", {
        result: { total: 4 },
      });
      stop();
      novu.emit("notifications.unread_count_changed", {
        result: { total: 5 },
      });

      expect(listener.mock.calls).toEqual([[4]]);
    });

    it("tells a listener each Notification as it arrives, as ours", () => {
      const client = openNotifications(settings);
      const listener = vi.fn();

      client.onReceived(listener);
      novu.emit("notifications.notification_received", {
        result: novuNotification(),
      });

      expect(listener).toHaveBeenCalledExactlyOnceWith(ours);
    });

    it("is connected once the socket connects, and not after an error or a disconnect", () => {
      const client = openNotifications(settings);
      const listener = vi.fn();
      client.onConnected(listener);

      expect(client.connected()).toBe(false);
      novu.emit("socket.connect.resolved", {});
      expect(client.connected()).toBe(true);
      novu.emit("socket.connect.resolved", {});
      novu.emit("socket.disconnect.resolved", {});
      expect(client.connected()).toBe(false);
      novu.emit("socket.connect.resolved", { error: failure });
      expect(client.connected()).toBe(false);

      // Told only when it changes.
      expect(listener.mock.calls).toEqual([[true], [false]]);
    });

    it("stops telling a connection listener once stopped", () => {
      const client = openNotifications(settings);
      const listener = vi.fn();

      client.onConnected(listener)();
      novu.emit("socket.connect.resolved", {});

      expect(listener).not.toHaveBeenCalled();
    });

    it("listens to nothing on the socket until asked, so opening doesn't connect", () => {
      openNotifications(settings);

      expect(novu.listening("notifications.unread_count_changed")).toBe(0);
      expect(novu.listening("notifications.notification_received")).toBe(0);
    });
  });

  describe("close", () => {
    it("stops listening, forgets its listeners and disconnects", () => {
      const client = openNotifications(settings);
      const listener = vi.fn();
      client.onConnected(listener);

      client.close();
      novu.emit("socket.connect.resolved", {});

      expect(listener).not.toHaveBeenCalled();
      expect(client.connected()).toBe(false);
      expect(novu.listening("socket.connect.resolved")).toBe(0);
      expect(novu.listening("socket.disconnect.resolved")).toBe(0);
      expect(novu.socket.disconnect).toHaveBeenCalledOnce();
    });
  });
});
