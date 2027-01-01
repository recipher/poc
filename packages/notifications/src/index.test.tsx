import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  defaultPreferences,
  useConnected,
  useNotifications,
  usePreferences,
  useUnreadCount,
  type NotificationsSettings,
} from "./index";
import { aNotification, fakeNotifications } from "./testing";

type Fake = ReturnType<typeof fakeNotifications>;

const opened = vi.hoisted(() => [] as { settings: unknown; fake: Fake }[]);
vi.mock("./novu", async () => {
  const { fakeNotifications } = await import("./testing");
  return {
    openNotifications: (settings: unknown) => {
      const fake = fakeNotifications();
      opened.push({ settings, fake });
      return fake.client;
    },
  };
});

const settings = (subscriberId = "ada@example.com"): NotificationsSettings => ({
  subscriberId,
  subscriberHash: `hash-${subscriberId}`,
  applicationIdentifier: "app-id",
  apiUrl: "https://api.novu.test",
  socketUrl: "wss://ws.novu.test",
});

afterEach(() => {
  opened.length = 0;
});

describe("useNotifications", () => {
  it("opens nothing without settings", () => {
    const { result } = renderHook(() => useNotifications(undefined));

    expect(result.current).toBeUndefined();
    expect(opened).toEqual([]);
  });

  it("opens the User's Notifications with the settings, and closes them once nothing uses them", () => {
    const { result, unmount } = renderHook(() => useNotifications(settings()));

    expect(opened).toHaveLength(1);
    expect(opened[0]!.settings).toEqual(settings());
    expect(result.current).toBe(opened[0]!.fake.client);

    unmount();

    expect(opened[0]!.fake.closed).toBe(true);
  });

  it("shares one client between every hook with the same settings, closing it after the last", () => {
    const first = renderHook(() => useNotifications(settings()));
    const second = renderHook(() => useNotifications(settings()));

    expect(opened).toHaveLength(1);
    expect(second.result.current).toBe(first.result.current);

    first.unmount();
    expect(opened[0]!.fake.closed).toBe(false);

    second.unmount();
    expect(opened[0]!.fake.closed).toBe(true);
  });

  it("opens another for other settings", () => {
    const ada = renderHook(() => useNotifications(settings()));
    const bob = renderHook(() => useNotifications(settings("bob@example.com")));

    expect(opened).toHaveLength(2);
    expect(bob.result.current).not.toBe(ada.result.current);

    ada.unmount();
    bob.unmount();
  });

  it("closes the old client and opens a new one when the settings change", () => {
    const { result, rerender, unmount } = renderHook(
      ({ subscriberId }) => useNotifications(settings(subscriberId)),
      { initialProps: { subscriberId: "ada@example.com" } },
    );

    rerender({ subscriberId: "bob@example.com" });

    expect(opened).toHaveLength(2);
    expect(opened[0]!.fake.closed).toBe(true);
    expect(result.current).toBe(opened[1]!.fake.client);
    unmount();
  });

  it("opens a fresh client after the last one closed", () => {
    renderHook(() => useNotifications(settings())).unmount();
    const { result, unmount } = renderHook(() => useNotifications(settings()));

    expect(opened).toHaveLength(2);
    expect(result.current).toBe(opened[1]!.fake.client);
    unmount();
  });
});

describe("useUnreadCount", () => {
  it("is 0 without a client", () => {
    const { result } = renderHook(() => useUnreadCount(undefined));

    expect(result.current).toBe(0);
  });

  it("gives the unread count once it arrives, then keeps it live", async () => {
    const fake = fakeNotifications([
      aNotification({ id: "n1" }),
      aNotification({ id: "n2", read: true }),
      aNotification({ id: "n3", done: true }),
    ]);
    const { result } = renderHook(() => useUnreadCount(fake.client));

    await waitFor(() => expect(result.current).toBe(1));

    act(() => fake.receive(aNotification({ id: "n4" })));
    expect(result.current).toBe(2);
  });

  it("stays 0 when the count fails, until one arrives live", async () => {
    const fake = fakeNotifications();
    fake.client.unreadCount = () => Promise.reject(new Error("Novu is down"));
    const { result } = renderHook(() => useUnreadCount(fake.client));
    await act(async () => {});

    expect(result.current).toBe(0);

    act(() => fake.receive(aNotification()));
    expect(result.current).toBe(1);
  });

  it("stops listening when unmounted", async () => {
    const fake = fakeNotifications([aNotification()]);
    const listen = fake.client.onUnreadCount;
    const stop = vi.fn();
    fake.client.onUnreadCount = (listener) => {
      const stopListening = listen(listener);
      return () => {
        stop();
        return stopListening();
      };
    };
    const { result, unmount } = renderHook(() => useUnreadCount(fake.client));
    await waitFor(() => expect(result.current).toBe(1));

    unmount();

    expect(stop).toHaveBeenCalledOnce();
  });

  it("never shows one client's count for another", async () => {
    const ada = fakeNotifications([
      aNotification(),
      aNotification({ id: "n2" }),
    ]);
    const bob = fakeNotifications([aNotification()]);
    const { result, rerender } = renderHook(
      ({ client }) => useUnreadCount(client),
      { initialProps: { client: ada.client } },
    );
    await waitFor(() => expect(result.current).toBe(2));
    let release!: () => void;
    bob.client.unreadCount = () =>
      new Promise((resolve) => (release = () => resolve(1)));

    rerender({ client: bob.client });
    expect(result.current).toBe(0);

    await act(async () => release());
    expect(result.current).toBe(1);
  });
});

describe("useConnected", () => {
  it("is false without a client", () => {
    const { result } = renderHook(() => useConnected(undefined));

    expect(result.current).toBe(false);
  });

  it("follows the live connection", () => {
    const fake = fakeNotifications();
    const { result } = renderHook(() => useConnected(fake.client));

    expect(result.current).toBe(false);
    act(() => fake.connect());
    expect(result.current).toBe(true);
    act(() => fake.disconnect());
    expect(result.current).toBe(false);
  });
});

describe("usePreferences", () => {
  const workflows = {
    worker: "worker-changed",
    account: "account-changed",
  } as const;

  it("is undefined until the preferences load, then gives each App's, the defaults for one Novu has none for", async () => {
    const fake = fakeNotifications([], {
      "worker-changed": { inApp: false, email: true },
      "other-changed": { inApp: false, email: false },
    });
    const release = fake.hold("preferences");
    const { result } = renderHook(() => usePreferences(fake.client, workflows));

    expect(result.current.preferences).toBeUndefined();
    await act(async () => release());

    expect(result.current.preferences).toEqual({
      worker: { inApp: false, email: true },
      account: defaultPreferences,
    });
    expect(result.current.error).toBeUndefined();
  });

  it("gives the error when they fail to load, and no preferences until a retry works", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = fakeNotifications();
    const failure = new Error("Novu is down");
    fake.failures.preferences = failure;
    const { result } = renderHook(() => usePreferences(fake.client, workflows));

    await waitFor(() => expect(result.current.error).toBe(failure));
    expect(result.current.preferences).toBeUndefined();
    expect(result.current.retrying).toBe(false);
    expect(logged).toHaveBeenCalledWith(expect.any(String), failure);

    fake.failures = {};
    act(() => result.current.retry());
    expect(result.current.retrying).toBe(true);
    await waitFor(() => expect(result.current.preferences).toBeDefined());
    expect(result.current.error).toBeUndefined();
    expect(result.current.retrying).toBe(false);
  });

  it("gives nothing without a client, and refuses to change one", async () => {
    const { result } = renderHook(() => usePreferences(undefined, workflows));

    expect(result.current.preferences).toBeUndefined();
    await expect(
      result.current.updatePreference("worker", "email", true),
    ).rejects.toThrow("Notifications aren’t set up here");
  });

  it("shows a change at once, then saves it to the App's workflow", async () => {
    const fake = fakeNotifications([], {
      "worker-changed": { inApp: true, email: false },
    });
    const { result } = renderHook(() => usePreferences(fake.client, workflows));
    await waitFor(() => expect(result.current.preferences).toBeDefined());
    const release = fake.hold("updatePreference");

    let saving!: Promise<void>;
    act(() => {
      saving = result.current.updatePreference("worker", "email", true);
    });
    expect(result.current.preferences?.worker).toEqual({
      inApp: true,
      email: true,
    });

    await act(async () => {
      release();
      await saving;
    });
    expect(fake.calls.updatePreference).toEqual([
      { workflow: "worker-changed", channel: "email", enabled: true },
    ]);
    expect(fake.preferences["worker-changed"]).toEqual({
      inApp: true,
      email: true,
    });
    expect(result.current.preferences?.worker).toEqual({
      inApp: true,
      email: true,
    });
  });

  it("starts a change to an App Novu has none for from the defaults", async () => {
    const fake = fakeNotifications();
    const { result } = renderHook(() => usePreferences(fake.client, workflows));
    await waitFor(() => expect(result.current.preferences).toBeDefined());

    await act(() => result.current.updatePreference("account", "inApp", false));

    expect(result.current.preferences?.account).toEqual({
      inApp: false,
      email: false,
    });
  });

  it("puts a change back and rejects when saving fails", async () => {
    const fake = fakeNotifications([], {
      "worker-changed": { inApp: true, email: false },
    });
    const { result } = renderHook(() => usePreferences(fake.client, workflows));
    await waitFor(() => expect(result.current.preferences).toBeDefined());
    const failure = new Error("Novu is down");
    fake.failures.updatePreference = failure;

    await act(async () => {
      await expect(
        result.current.updatePreference("worker", "email", true),
      ).rejects.toBe(failure);
    });

    expect(result.current.preferences?.worker).toEqual({
      inApp: true,
      email: false,
    });
  });

  it("never shows one client's preferences for another", async () => {
    const ada = fakeNotifications([], {
      "worker-changed": { inApp: false, email: true },
    });
    const bob = fakeNotifications();
    const { result, rerender } = renderHook(
      ({ client }) => usePreferences(client, workflows),
      { initialProps: { client: ada.client } },
    );
    await waitFor(() => expect(result.current.preferences).toBeDefined());
    const release = bob.hold("preferences");

    rerender({ client: bob.client });
    expect(result.current.preferences).toBeUndefined();

    await act(async () => release());
    expect(result.current.preferences?.worker).toEqual(defaultPreferences);
  });
});
