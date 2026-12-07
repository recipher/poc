/**
 * Who an Event's Change is told to, and what each is told: the subject, the
 * one-sentence body, and the `data` the Inbox opens the record with
 * (ADR 0019). Worded here, in our code, so Novu's step only shows it.
 */

import {
  accountFields,
  type Author,
  type Event,
  type EventKind,
  workerFields,
} from "@poc/events";

/** What `record-changed` carries in its payload's `data`. */
export interface NotificationData {
  /** The App whose Event it is: its slug, never `inbox`. */
  app: "worker" | "account";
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
 * record's Changes tab (an edit) rather than its Details.
 */
interface Told {
  to: string | undefined;
  body: string;
  changes?: boolean;
}

/** An email as a key: trimmed and lowercased, or undefined if blank. */
function emailKey(email: unknown) {
  return typeof email === "string"
    ? email.trim().toLowerCase() || undefined
    : undefined;
}

/** The labels of `before`'s fields, in form order. */
function labels(
  fields: Record<string, string>,
  before: Record<string, unknown>,
) {
  return Object.entries(fields)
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
  before: Record<string, unknown> | undefined,
  field: string,
  after: unknown,
) {
  if (!before || !Object.hasOwn(before, field)) return undefined;
  const [from, to] = [emailKey(before[field]), emailKey(after)];
  return from === to ? undefined : { from, to };
}

/** What a Change to an Account tells whom. */
function aboutAccount(event: Extract<Event, { source: "poc.account" }>) {
  const { by, account, before } = event.detail;
  const kind = kindOf(event);
  const name = account.name;
  const owner = emailKey(account.ownerEmail);
  const fields = labels(accountFields, before ?? {});
  const told: Told[] = (() => {
    switch (kind) {
      case "added":
        return [
          { to: owner, body: `${by.name} added ${name}, and you own it.` },
        ];
      case "archived":
      case "restored":
        return [{ to: owner, body: `${by.name} ${kind} ${name}.` }];
      case "changed": {
        const moved = ownerChange(before, "ownerEmail", account.ownerEmail);
        if (moved?.to) {
          return [
            { to: moved.to, body: `${by.name} made you the Owner of ${name}.` },
            {
              to: moved.from,
              body: `${by.name} made ${moved.to} the Owner of ${name}, so you no longer own it.`,
            },
          ];
        }
        return [
          {
            to: owner,
            body: `${by.name} changed ${fields.length > 0 ? list(fields) : name}.`,
            changes: true,
          },
        ];
      }
    }
  })();
  return {
    told,
    subject: name,
    fields,
    app: "account" as const,
    path: `/accounts/${account.id}`,
    recordId: account.id,
  };
}

/**
 * What a Change to a Worker tells whom, in the second person: a Worker is
 * their own Owner, by their `email`.
 */
function aboutWorker(event: Extract<Event, { source: "poc.worker" }>) {
  const { by, worker, before } = event.detail;
  const kind = kindOf(event);
  const owner = emailKey(worker.email);
  const fields = labels(workerFields, before ?? {});
  const added = `${by.name} added you as a Worker.`;
  const told: Told[] = (() => {
    switch (kind) {
      case "added":
        return [{ to: owner, body: added }];
      case "archived":
      case "restored":
        return [{ to: owner, body: `${by.name} ${kind} your Worker record.` }];
      case "changed": {
        const moved = ownerChange(before, "email", worker.email);
        if (moved?.to) {
          return [
            { to: moved.to, body: added },
            {
              to: moved.from,
              body: `${by.name} moved your Worker record to ${moved.to}.`,
            },
          ];
        }
        return [
          {
            to: owner,
            body: `${by.name} changed your ${fields.length > 0 ? list(fields) : "Worker record"}.`,
            changes: true,
          },
        ];
      }
    }
  })();
  return {
    told,
    subject: worker.name,
    fields,
    app: "worker" as const,
    path: `/workers/${worker.id}`,
    recordId: worker.id,
  };
}

/** The kind of an Event, from its `detail-type`: `Account archived` → `archived`. */
function kindOf(event: Event): EventKind {
  return event.detailType.split(" ")[1] as EventKind;
}

/**
 * The Notifications an Event makes, one per User told: the Owner after the
 * write, and on an Owner change the Owner before it too, never the Author
 * (by email, as keys), and nobody when the Author is System.
 */
export function notificationsFor(event: Event): Notification[] {
  const { by } = event.detail;
  if (by.id === "system") return [];
  const author = emailKey(by.email);
  const about =
    event.source === "poc.account" ? aboutAccount(event) : aboutWorker(event);
  return about.told
    .filter((told): told is Told & { to: string } =>
      Boolean(told.to && told.to !== author),
    )
    .map(({ to, body, changes }) => ({
      to,
      subject: about.subject,
      body,
      data: {
        app: about.app,
        path: changes ? `${about.path}/changes` : about.path,
        kind: kindOf(event),
        recordId: about.recordId,
        fields: about.fields,
        author: by,
      },
    }));
}
