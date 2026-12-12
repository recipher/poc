# Maintenance console: PROTOTYPE, throwaway

**Question:** what should the operators' console for Maintenance look like,
given that it must not be part of the suite?

It lives here, not in `packages/`, because ADR 0048 keeps Maintenance out of
the suite on purpose: "There's no page for it in Access, because Access,
Auth0 or FGA may be what's broken." The real console would need only the
operator's AWS credentials. It would read and write the switch
(`/poc/<stage>/platform/maintenance`, ADR 0048 and 0054) in SSM directly,
and enable and disable the subscribers' event source mappings in Lambda, in
the order `scripts/maintenance/maintenance.ts` uses. That script already
takes its AWS clients injected, so the console could reuse it.

Here every stage is an in-memory stub, seeded with believable states, and
reset on reload. Nothing reaches AWS. "Switch and calls" in the header shows
the parameter's raw value, every mapping, and the SSM and Lambda calls each
action would have made.

## Run it

From the repository root:

    npm run prototype:maintenance-console

It opens http://localhost:5199/?variant=A. Flip between variants with the
bar at the bottom, or the ← and → keys.

## Variants

- **A, Control board** (`?variant=A`): one table, a row for the suite and
  each App, every action on its row, and every writer's status as
  `status` reports it, below.
- **B, Runbook timeline** (`?variant=B`): a fortnight's timeline of what's
  announced and shut, then each piece of work as a job walking the runbook:
  announce, shut, deploy, check status (the writers), reopen.
- **C, Users' eye view** (`?variant=C`): a mock of the Shell as Users see it
  on the stage. Click the logo or an App to act on it, and the mock
  previews the change while it's being typed.

Every variant shows the subscribers as `status` does: each buffered
subscriber's mapping (running, paused, or none on the stage), unbuffered
subscribers and scheduled jobs, and a flag on any that disagree with the
switch, with a button to put it right.

## Seeded states

- **production:** Legal Entities is shut, with an end time and a message.
  The whole suite is announced for 4 days ahead. Holidays' announcement is
  past due, so it warns. AccountSubscriber is paused though Account is open,
  so it's flagged.
- **qa:** Worker has been shut for 9 days, so it warns about SQS's 14.
  EntitiesSubscriber has no mapping on qa (Legal Entities not re-vendored).
