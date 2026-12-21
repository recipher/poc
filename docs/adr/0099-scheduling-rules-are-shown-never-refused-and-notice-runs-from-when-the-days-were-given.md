# Scheduling rules are shown, never refused, and notice runs from when the days were given

A **Type** counted per **Leave year** may have **Scheduling rules**: **Limits**, which Standing Time off breaks as soon as it's there, and **Requirements**, which are not yet met until their window closes. Time already refuses some things: days outside an **Arrival**'s **Window**, days outside the **Worker**'s employment, and Time off backdated further than its **Policy** allows (a refusal that binds the **Worker**, never an **Approver**). Other things it shows and never refuses: going over the most **Blocks**, a **Balance** below nothing, leave taken before it's earned ([0097](./0097-accrual-earns-a-monthly-share-of-the-allowance-not-a-rate-and-a-waiting-period-is-its-own-setting.md)), and Time off inside a **Waiting period**. Notice is the Limit that looks most like a refusal, since it mirrors backdating. **So no Scheduling rule ever refuses Time off: each is shown to the Worker and their Approvers, in the same way when booking, deciding and recording, and approving needs no extra step. Notice runs from the day the Time off was given to its first day, days added by a change run from the day of the change, and Time off given on or after its first day isn't judged for notice.**

## Why notice doesn't refuse

Statutory notice is a duty the employer owes the Worker. Denmark's 3 months for hovedferie and 1 month otherwise (Ferieloven § 9(2)), and Brazil's 30 days (CLT art. 135), are owed by the employer when it places the leave, and they give way to agreement. A Worker who asks for next week off and has their **Approver** agree breaks no statute. If notice refused, a rule that exists to protect the Worker would block them. Backdating is different: it keeps the record honest, and that's why it binds the Worker alone. Where notice matters most, an Approver recording Leave for a Worker, a refusal would bind nobody the statute is aimed at, so it's shown to the Approver instead. An Approver who wants to enforce a rule declines the request.

## How it works

- **Every Limit is shown, never refused**: notice, the most in one Block, the shortest Block, the Block start day and the most Blocks. A Requirement is shown as not yet met, met or unmet. Cancelling the Time off that met one makes it unmet, and nothing stops the cancelling.
- **The same at every step.** Booking, deciding a request and recording all show the Worker and their Approvers the same thing. Approving or recording with a Limit broken needs no confirming and no reason.
- **Notice runs from when the days were given.** A piece of Time off is given on the day it is asked for or recorded. When a change of its dates adds days it didn't cover before, those days run from the day of the change, and the rest keep the day the piece was first given. Giving days back never makes notice worse. [0100](./0100-scheduling-rules-are-worked-out-when-read-and-time-stores-only-the-day-each-day-of-time-off-was-given.md) stores the day each day was given.
- **Backdated Time off isn't judged for notice.** Time off given on or after its first day has had no notice to give. Its other Limits and the Requirements still judge it, because they're about the shape of the leave, not its timing.
- **No Policy setting makes a Scheduling rule refuse.**

## Considered Options

- **Notice refuses the Worker, as backdating does.** This turns a protection against the person it protects, and it misses the employer-placed case the statutes are about.
- **Notice refuses everyone.** This also stops an agreement the statutes allow.
- **An Approver acknowledges a broken Limit before approving.** This adds a step every booking flow has to carry, for something already shown on the screen. Declining is already how an Approver says no.
- **Notice from when the piece was first given, whatever changes.** An Approver could move a Worker's leave two weeks earlier and it wouldn't show.
- **Notice from the piece's latest change.** Shortening a booking would flag it.
- **A per-rule switch to refuse.** This adds a setting, and with it a second kind of Scheduling rule, for what declining already does.

## Consequences

- Time off can stand while it breaks a Limit, so whatever shows Scheduling rules has to show broken ones on Time off already Standing, not only at booking.
- Judging notice needs the day each piece of Time off, and each day a change added, was given.
