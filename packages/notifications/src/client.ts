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
 * Which of the Notifications that aren't done a list holds: those from one
 * App (by slug), or from every App, and only the unread ones, or all.
 */
export type NotificationsFilter = { app?: string; unread?: boolean };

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
   * Page `page` (from 1) of the Notifications that aren't done and fit the
   * filter, newest first, `pageSize` to a page, fresh each call. A page past
   * the end is empty, its `total` still right.
   */
  list(
    args: { page: number } & NotificationsFilter,
  ): Promise<NotificationsPage>;
  /** How many are unread, in all and from each of `apps` (slugs), in one call. */
  unreadCounts(apps: readonly string[]): Promise<UnreadCounts>;
  markRead(id: string): Promise<void>;
  /** Marks every Notification read, or every one from `app`. */
  markAllRead(app?: string): Promise<void>;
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
