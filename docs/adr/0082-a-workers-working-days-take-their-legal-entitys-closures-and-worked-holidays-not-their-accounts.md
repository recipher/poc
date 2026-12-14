# A Worker's Working days take their Legal Entity's Closures and Worked Holidays, not their Account's

Time counted a **Worker**'s **Working days** with their **Account**'s **Closures**, wherever the Account was, and its **Worked Holidays** only when the Account was in the Worker's **Country**. But an Account's dates are kept for its **Schedules**, as a **Party** to their **Milestones** ([0063](./0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)), in its own Country. A UK Account's 24 December Closure shut its German Workers, and nothing gave those Workers the days their German employer shuts or works. A Worker's employer is the **Legal Entity** that pays them, and it is always in their Country when they're placed. **So a Worker's Working days take the Closures and Worked Holidays of the Legal Entity of their Pay group, and never their Account's or a Payroll provider's.**

- **Who it is.** The Legal Entity of the Worker's **Pay group**, an **EOR worker**'s **Employer of record** included, so only we can shut or work days for an Account's EOR workers. A Worker in no Pay group, **Unallocated** or not, gets no Closures or Worked Holidays, and nor does one whose Pay group or Legal Entity is **Archived**.
- **Misassigned.** A **Misassigned** Worker whose Legal Entity is no longer in their Country keeps its Closures but not its Worked Holidays: a Worked Holiday is a date in another Country's calendar, so it would make one of the Worker's own Holidays a Working day.
- **Shared by the Legal Entity's Event.** Entities' Legal Entity Events carry its Closures and Worked Holidays as two optional lists, a missing one meaning none, as Account's do, into Time's **Copy** ([0014](./0014-apps-share-data-by-events-into-copies.md)). Account's Events still carry its own, for Entities' Schedules. Time ignores them.
- **Recounted as any calendar change.** A change to a Legal Entity's Closures or Worked Holidays **Recounts** its Workers' Time off to come, as does a Worker's move to another Pay group, or a Pay group or Legal Entity being Archived or restored, under 0066's rules: open Absence written to today first, in the receiver's transaction ([0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md)). An Account's Closures and Worked Holidays recount nothing.
- **No Notifications.** A change to a Legal Entity's Closures tells nobody: Workers see it in their calendar.

## Considered Options

- **The Account's dates, as before.** They're the Account's own, in its own Country, so its Workers in other Countries were shut on dates that mean nothing to them and missed the ones that do.
- **Both the Account's and the Legal Entity's Closures.** It keeps an Account-wide shutdown in one place, but it still gives Workers dates kept for payroll scheduling, and the Account couldn't shut an EOR worker's employer anyway.
- **The Payroll provider's too.** They say when payroll gets run, not when the Worker works.

## Consequences

- The switch moves nothing already held, since production doesn't exist yet. Entities deploys first, so its Legal Entity Events carry the lists, then Time, then Entities' `npm run announce`. Until now a Closure or Worked Holiday bumped its Legal Entity's `version` without announcing it, so Time's Copy of a Legal Entity with dates is a version behind, and the announce fills it and Recounts its Workers ([0045](./0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). A Legal Entity announced since its last day write is held at its latest `version` without them, which `applyToCopy` won't apply again: its dates are entered again, or Time's database on `qa`, whose data is only for testing, is reset to its seed. No Account on `qa` has dates, so no Worker's days to come were counted by them.
- An Account that shuts everywhere for a week enters it on each of its Legal Entities.
- Under **Floating** Holidays, the Legal Entity's Closures stay days off, as the Account's did ([0078](./0078-a-policy-makes-a-workers-holidays-fixed-or-floating-and-floating-ones-join-one-types-entitlement.md)).
