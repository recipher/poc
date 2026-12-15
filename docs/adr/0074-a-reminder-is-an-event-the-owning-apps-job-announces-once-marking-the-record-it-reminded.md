# A reminder is an Event the owning App's job announces once, marking the record it reminded

A **Worker** is told before the days of a **Carry-over** **Lapse**. Nothing a **User** does causes that: it is the first **Notification** that comes of time passing, where every other follows a write ([0019](./0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)). **The App that owns the record decides that a reminder is due, and announces it as an Event like any other.** Time's daily job ([0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md)) finds every Carry-over within 28 days of the day it expires, not yet expired and not yet reminded, whose Worker would lose days that day, and in one transaction puts a `Carry-over expiring` Event in the outbox ([0044](./0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)) and marks the Carry-over as reminded. The Inbox makes the Notification from the Event as it makes every other, finding the Worker by FGA ([0072](./0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)), and knows nothing of Carry-overs, expiries or dates.

## How it works

- **A window, not a day.** The job asks "inside the last 28 days and not yet reminded", never "28 days out today", so a missed run, or a Carry-over made late inside the window, is reminded by the next run.
- **Once, kept by the mark.** The mark and the outbox row commit together, so a Carry-over is never marked without its Event, nor announced twice. One fixed again after its reminder is not reminded again, whatever its days are now.
- **Only when something would be lost**, counting every day of **Standing** Time off up to the expiry as use, **Requested** included. A Worker who has left or is **Archived** gets none.
- **The Event carries the figures of that day**: the days unused and the last day to use them, worked out when the job ran. Nothing reads them back from Time.
- **Setting the mark is no Change**: the Carry-over's figures are as they were.

## Considered Options

- **The Inbox schedules it**: the Inbox would need a Copy of Carry-overs and of the Time off that uses them, and Time's rule for what would lapse, to know whether anything is still unused on the day. The owning App already has all three.
- **A table of reminders sent**, beside the Carry-overs: right when a record has many reminders or their lead times vary. A Carry-over has one, with a lead fixed in code, so a mark on the row is the whole of it, and the window reads it in one query.
- **The vendor's delayed send**, scheduled when the Carry-over is made: whether days will lapse isn't known until the day, so the send would have to be cancelled or rewritten each time the Worker's Time off changed, in a system Time doesn't hold a key to ([0020](./0020-notifications-go-through-novu-cloud-in-the-eu.md)).

## Consequences

- The Notification's figures can be out of date by the time it's read: the page it opens says what's true now.
- A Worker who books the days after being reminded, cancels, and has them lapse is not reminded again.
- A second reminder, or a lead time a **Policy** sets, outgrows the mark: that is when the table of reminders sent comes in.
- The next reminder an App needs follows this: its own job, its own window, a mark on its own record, an Event of its own.
- A Carry-over's **Protected days** ([0085](./0085-a-carry-over-keeps-protected-days-beyond-its-cap-each-with-the-use-by-date-it-began-with.md)) have dates of their own, so each part is a record with its own mark, reminded by its own Event.
