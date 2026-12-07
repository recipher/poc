# Inbox makes Notifications from Events that carry their before state

An **Owner** is told about each **Change** to a **Worker** or **Account** they own, and a replaced Owner is told too, unless they or **System** are its **Author**. A **Notification** names what changed. So whoever makes it needs the record's state before the write, which an **Event** has never carried ([0014](./0014-apps-share-data-by-events-into-copies.md)): only the owning **App**'s **History** holds it ([0018](./0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)).

**Every Event gains an optional `before`**: the fields the write changed, with their values before it, just as its Change's `before` holds them. `writeAndAnnounce` fills it from what the write already hands `addChange`, so a publishing App does nothing new. An `added` Event has none. Like any new field, receivers treat it as optional and Copies ignore it.

**The Inbox App's own subscriber makes and sends every Notification.** `InboxSubscriber` hears both sources and decides who is told: the Owner after the write and, when `before` holds a different Owner email, the Owner before it, leaving out whoever is the Author, and everyone when the Author is System. It is the only component holding the vendor's secret. A Notification's **App** is the one whose Event caused it (Worker or Account), not Inbox.

**A Notification is identified by its Event's `id` and its recipient**, so an Event the Bus delivers twice tells nobody twice. Order doesn't matter: each Event is its own Change, told once. How the dedupe is enforced (the vendor's idempotency key, or a table of our own) follows from the vendor.

**A `changed` Event without `before`**, from a server one deploy behind or an outbox row written before the deploy that adds it, still tells the Owner after the write, without naming what changed, and tells no replaced Owner.

## Considered Options

- **The owning App makes Notifications in its write**, from the Change, and sends them through an outbox: the exact before state, and no duplicates from the Bus. But Worker, Account and every later publishing App would each hold the vendor's secret and the rules about who is told, and the vendor's call would share the write's 2 s drain. ADR 0017 turned down the same shape for Auth0.
- **A subscriber reads the Change from the owning App**: no App reads another's database ([0010](./0010-each-app-owns-its-database.md)), and an API for it would be a new service-to-service call with its own authorisation, for data the Event can simply carry.
- **Access's subscriber**: it already hears both sources and knows Owners, but it runs one at a time for Auth0's rate limits, and would mix Users with Notifications.
- **A Notifier Lambda belonging to no App**: every receiver so far is an App's, and Inbox talks to the vendor anyway.

## Consequences

- Events grow by the changed fields. Copies pay nothing beyond parsing and stripping them.
- Notifications inherit the Bus's guarantee: usually a second or two after the write, at least once, and lost if an Event fails for good. History stays the complete record.
- A Change made while a publisher is a deploy behind tells only the current Owner, in general terms.
