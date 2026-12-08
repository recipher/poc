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

/** One page of a list of Notifications, and how many the whole list holds. */
export type NotificationsPage = {
  notifications: Notification[];
  /** How many there are on every page together. */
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

/**
 * A Channel a Notification reaches its User on: In-app (the Inbox and the
 * header) or Email.
 */
export type Channel = "inApp" | "email";

/**
 * A User's Notification preferences for one workflow: whether each Channel
 * tells them.
 */
export type ChannelPreferences = Record<Channel, boolean>;

/**
 * A User's Notification preferences, by workflow id (`worker-changed`,
 * say), for every workflow that isn't critical: a critical one always tells
 * them, so it has none.
 */
export type Preferences = Record<string, ChannelPreferences>;

/** One Notification's id, or many. */
export type Ids = string | readonly string[];

/** How many Notifications are unread: in all, and from each App asked about. */
export type UnreadCounts = {
  total: number;
  /** By App slug: one for each App asked about. */
  apps: Record<string, number>;
};

/**
 * One User's Notifications, open in the browser. Every call rejects on
 * failure. `close` drops it, live connection and all.
 */
export interface NotificationsClient {
  /** How many Notifications are unread. */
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
  /** How many are unread, in all and from each of `apps` (slugs), in one call. */
  unreadCounts(apps: readonly string[]): Promise<UnreadCounts>;
  /** Marks one Notification read, or many (by id). */
  markRead(ids: Ids): Promise<void>;
  /** Marks one Notification unread, or many. Only for those not done. */
  markUnread(ids: Ids): Promise<void>;
  /** Puts one Notification away, or many, out of the Inbox into Done, marking them read. */
  markDone(ids: Ids): Promise<void>;
  /** Brings one Notification back from Done, or many, leaving them read. */
  moveToInbox(ids: Ids): Promise<void>;
  /** Marks every Notification read, or every one from `app`. */
  markAllRead(app?: string): Promise<void>;
  /** The User's Notification preferences, fresh each call. */
  preferences(): Promise<Preferences>;
  /** Turns `channel` on or off for the User's Notifications from `workflow`. */
  updatePreference(
    workflow: string,
    channel: Channel,
    enabled: boolean,
  ): Promise<void>;
  /** Calls `listener` with the unread count whenever it changes. Returns a function that stops it. */
  onUnreadCount(listener: (count: number) => void): () => void;
  /**
   * Calls `listener` with each Notification as it arrives, over the live
   * connection. Returns a function that stops it.
   */
  onReceived(listener: (notification: Notification) => void): () => void;
  /** Whether the live connection is open, so changes arrive as they happen. */
  connected(): boolean;
  /** Calls `listener` whenever `connected()` changes. Returns a function that stops it. */
  onConnected(listener: (connected: boolean) => void): () => void;
  close(): void;
}
