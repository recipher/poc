/**
 * Who an Event's Change is told to, and what each is told: the subject, the
 * one-sentence body, and the `data` the Inbox opens the record with
 * (ADR 0019). Worded here, in our code, so Novu's step only shows it.
 */

import type { NotifyingAppSlug } from "@poc/chrome/apps";
import {
  accountChangesPage,
  accountPage,
  workerChangesPage,
  workerPage,
} from "@poc/chrome/record-pages";
import {
  type AccountEvent,
  accountFields,
  type Author,
  type Event,
  eventKind,
  type EventKind,
  type WorkerEvent,
  workerFields,
} from "@poc/events";
import { subscriberId } from "@poc/notifications/server";

/**
 * What a record Event's workflow (`worker-changed` or `account-changed`)
 * carries in its payload's `data`.
 */
export interface NotificationData {
  /** The App whose Event it is: its slug, one Notifications come from. */
  app: NotifyingAppSlug;
  /** The record's path in that App, starting with one `/`. */
  path: string;
  kind: EventKind;
  recordId: string;
  /** The changed fields' labels, in form order. */
  fields: string[];
  author: Author;
}

/** One User's Notification about an Event. */
export interface Notification {
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: NotificationData;
}

/**
 * A sentence for one recipient: its body, and whether it opens the
 * record's Changes tab (an edit) rather than its own page.
 */
interface Told {
  to: string | undefined;
  body: string;
  changes?: boolean;
}

/**
 * The record an Event is about, and the sentences it's told in: those
 * that differ between Accounts and Workers.
 */
interface About {
  app: NotifyingAppSlug;
  /** The record's page in its App, and its Changes tab. */
  path: string;
  changesPath: string;
  id: string;
  /** The record's name after the write: the subject. */
  name: string;
  /** The field holding the Owner's email, and its value after the write. */
  owner: { field: string; email: unknown };
  /** The record's field labels, in form order. */
  labels: { [field: string]: string };
  says: {
    added: string;
    archived: string;
    restored: string;
    /** An edit, naming the fields changed, or none if `before` names none. */
    changed(fields: string | undefined): string;
    /** To the new Owner, on an Owner change. */
    madeOwner: string;
    /** To the old Owner, on an Owner change, naming the new one. */
    noLongerOwner(newOwner: string): string;
    /** To the old Owner, when the record is left with none. */
    ownerRemoved?: string;
  };
}

/** An email as a key (ADR 0021), or undefined if it isn't one or is blank. */
function emailKey(email: unknown) {
  return typeof email === "string"
    ? subscriberId(email) || undefined
    : undefined;
}

/** The labels of `before`'s fields, in form order. */
function labelsOf(
  labels: { [field: string]: string },
  before: { [field: string]: unknown },
) {
  return Object.entries(labels)
    .filter(([field]) => Object.hasOwn(before, field))
    .map(([, label]) => label);
}

/** "A", "A and B", "A, B and C", then "A, B, C and N more". */
function list(labels: string[]) {
  const named = labels.slice(0, 3);
  const more = labels.length - named.length;
  if (more > 0) return `${named.join(", ")} and ${more} more`;
  if (named.length === 1) return named[0];
  return `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
}

/**
 * When `before` holds the Owner's email and it differs from the one after
 * the write, as keys: the Owners before and after. Undefined otherwise.
 */
function ownerChange(
  before: { [field: string]: unknown } | undefined,
  { field, email }: About["owner"],
) {
  if (!before || !Object.hasOwn(before, field)) return undefined;
  const [from, to] = [emailKey(before[field]), emailKey(email)];
  return from === to ? undefined : { from, to };
}

/** An Account, its Owner by `ownerEmail`. */
function account({ detail: { by, account } }: AccountEvent): About {
  const name = account.name;
  return {
    app: "account",
    path: accountPage(account.id).to,
    changesPath: accountChangesPage(account.id).to,
    id: account.id,
    name,
    owner: { field: "ownerEmail", email: account.ownerEmail },
    labels: accountFields,
    says: {
      added: `${by.name} added ${name}, and you own it.`,
      archived: `${by.name} archived ${name}.`,
      restored: `${by.name} restored ${name}.`,
      changed: (fields) => `${by.name} changed ${fields ?? name}.`,
      madeOwner: `${by.name} made you the Owner of ${name}.`,
      noLongerOwner: (newOwner) =>
        `${by.name} made ${newOwner} the Owner of ${name}, so you no longer own it.`,
      ownerRemoved: `${by.name} removed you as the Owner of ${name}.`,
    },
  };
}

/**
 * A Worker, in the second person: a Worker is their own Owner, by their
 * `email`, which they always have.
 */
function worker({ detail: { by, worker } }: WorkerEvent): About {
  const added = `${by.name} added you as a Worker.`;
  return {
    app: "worker",
    path: workerPage(worker.id).to,
    changesPath: workerChangesPage(worker.id).to,
    id: worker.id,
    name: worker.name,
    owner: { field: "email", email: worker.email },
    labels: workerFields,
    says: {
      added,
      archived: `${by.name} archived your Worker record.`,
      restored: `${by.name} restored your Worker record.`,
      changed: (fields) =>
        `${by.name} changed your ${fields ?? "Worker record"}.`,
      madeOwner: added,
      noLongerOwner: (newOwner) =>
        `${by.name} moved your Worker record to ${newOwner}.`,
    },
  };
}

/** What a kind of Event about `record` tells whom. */
function told(
  kind: EventKind,
  record: About,
  before: { [field: string]: unknown } | undefined,
  fields: string[],
): Told[] {
  const { says } = record;
  const owner = emailKey(record.owner.email);
  switch (kind) {
    case "added":
    case "archived":
    case "restored":
      return [{ to: owner, body: says[kind] }];
    case "changed": {
      const moved = ownerChange(before, record.owner);
      if (moved?.to) {
        return [
          { to: moved.to, body: says.madeOwner },
          { to: moved.from, body: says.noLongerOwner(moved.to) },
        ];
      }
      if (moved && says.ownerRemoved) {
        return [{ to: moved.from, body: says.ownerRemoved }];
      }
      return [
        {
          to: owner,
          body: says.changed(fields.length > 0 ? list(fields) : undefined),
          changes: true,
        },
      ];
    }
  }
}

/**
 * The Notifications an Event makes, one per User told: the Owner after the
 * write, and on an Owner change the Owner before it too, never the Author
 * (by email, as keys), and nobody when the Author is System.
 */
export function notificationsAbout(event: Event): Notification[] {
  const { by, before } = event.detail;
  if (by.id === "system") return [];
  const author = emailKey(by.email);
  const kind = eventKind(event);
  const record =
    event.source === "poc.account" ? account(event) : worker(event);
  const fields = labelsOf(record.labels, before ?? {});
  return told(kind, record, before, fields)
    .filter((told): told is Told & { to: string } =>
      Boolean(told.to && told.to !== author),
    )
    .map(({ to, body, changes }) => ({
      to,
      subject: record.name,
      body,
      data: {
        app: record.app,
        path: changes ? record.changesPath : record.path,
        kind,
        recordId: record.id,
        fields,
        author: by,
      },
    }));
}
