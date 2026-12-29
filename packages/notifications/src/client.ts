/**
 * A Notification as our code sees it, whichever vendor keeps it. `app` and
 * `path` are the record's App and its Location in that App, as
 * `InboxSubscriber` sent them: check them before navigating. `done` is put
 * away, out of the Inbox; a done Notification is always read.
 */
export type Notification = {
  id: string;
  subject: string;
  body: string;
  app: string;
  path: string;
  read: boolean;
  done: boolean;
  /** ISO 8601. */
  createdAt: string;
};

/** How many Notifications the bell's sheet shows. */
export const latestCount = 10;

/** How many Notifications the Inbox shows to a page. */
export const pageSize = 10;

export type NotificationsPage = {
  notifications: Notification[];
  total: number;
};

/**
 * Which Notifications a list holds: those done, or those that aren't (the
 * Inbox's); from one App (by slug), or from every App; and only the unread
 * ones, or all. A done Notification is read, so `unread` with `done` is
 * ignored.
 */
export type NotificationsFilter = {
  done?: boolean;
  app?: string;
  unread?: boolean;
};

export type Channel = "inApp" | "email";

export type ChannelPreferences = Record<Channel, boolean>;

/**
 * A User's Notification preferences, by workflow id (`worker-changed`,
 * say), for every workflow that isn't critical: a critical one always tells
 * them, so it has none.
 */
export type Preferences = Record<string, ChannelPreferences>;

export type Ids = string | readonly string[];

export type UnreadCounts = {
  total: number;
  apps: Record<string, number>;
};

/**
 * One User's Notifications, open in the browser. Every call rejects on
 * failure. `close` drops it, live connection and all.
 */
export interface NotificationsClient {
  unreadCount(): Promise<number>;
  /** The latest (`latestCount`) Notifications that aren't done, newest first. */
  latest(): Promise<Notification[]>;
  /**
   * Page `page` (from 1) of the Notifications that fit the filter (those
   * not done, unless it says `done`), newest first, `pageSize` to a page,
   * fresh each call. A page past the end is empty, its `total` still right.
   */
  list(
    args: { page: number } & NotificationsFilter,
  ): Promise<NotificationsPage>;
  unreadCounts(apps: readonly string[]): Promise<UnreadCounts>;
  markRead(ids: Ids): Promise<void>;
  /** Only for Notifications not done. */
  markUnread(ids: Ids): Promise<void>;
  /** Moves out of the Inbox into Done, marking them read. */
  markDone(ids: Ids): Promise<void>;
  /** Brings back from Done, leaving them read. */
  moveToInbox(ids: Ids): Promise<void>;
  markAllRead(app?: string): Promise<void>;
  preferences(): Promise<Preferences>;
  updatePreference(
    workflow: string,
    channel: Channel,
    enabled: boolean,
  ): Promise<void>;
  onUnreadCount(listener: (count: number) => void): () => void;
  onReceived(listener: (notification: Notification) => void): () => void;
  connected(): boolean;
  onConnected(listener: (connected: boolean) => void): () => void;
  close(): void;
}
