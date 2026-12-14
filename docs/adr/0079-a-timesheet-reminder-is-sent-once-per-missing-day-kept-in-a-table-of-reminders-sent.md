# A Timesheet reminder is sent once per Missing day, kept in a table of reminders sent

A **Worker** whose **Timesheet** is Required is reminded of each day that turns **Missing**, once. It follows [0074](./0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md): Time's own job decides and announces an Event, and the Inbox makes the **Notification**. But a **Missing** day has no row to mark, since it is worked out when read ([0076](./0076-whether-a-day-needs-a-timesheet-record-is-worked-out-when-read-from-time-offs-dates.md)), so this is where 0074's table of reminders sent comes in: one row per **Worker** and date reminded.

- **Its own job, daily at 12:05 UTC**, just after the day before turns **Missing** ([0077](./0077-a-stretch-is-wall-clock-time-on-the-day-it-starts-with-no-time-zone.md)): the next morning to lunchtime in Europe and the Americas, its evening in Asia and Australia. The Carry-over job's 00:05 UTC would reach a Spanish **Worker** at 01:05, two days on.
- **A window, not a day.** The job finds the days **Missing** in the last 7 with no row, so a missed run catches up and a day that turns **Missing** inside the window, by **Requested** Leave being **Declined**, is still reminded. One older than that isn't: the Decline had its own **Notification**.
- **One Event per Worker per run**, `Timesheet missing`, carrying the dates newly reminded; its rows and its outbox row commit together, so no day is reminded twice. Rows are never deleted, so a day recorded and later emptied is not reminded again.
- **Only Required, only Missing.** **Workers** on Optional, outside their employment or **Archived** get none, as **Missing** never applies to them.
- **No nudge before Missing.** Time has no zone for a **Worker**, so it can't know when their day ends; the Week sheet shows today unrecorded.
- **Approvers aren't told.** They see **Missing** days in their view. A **Notification** each time one of many **Workers** forgets would make them turn Time off, and Time's preference is one for the whole **App**, Time off requests included.

## Considered Options

- **A weekly reminder** of last week's **Missing** days: quieter, but the record is meant to be daily, and a gap is harder to fill a week on.
- **Reminding every Missing day on every run** until it's recorded: endless, worst for a **Worker** who hasn't entered their Time off.
- **A "reminded up to" date per Worker**: one row, but a day that turns **Missing** behind it is never reminded.
- **A digest for Approvers** of their **Workers**' **Missing** days, daily or weekly: Team already shows each **Worker**'s Missing days and filters by them, and a digest would need its own Event, its own record of what was sent and rules for a **Worker** with many **Approvers**, while muting it would mute Time off requests too, as Time's preference is one for the whole **App**. It may come with per-Event preferences or if **Approvers** ask for it.

## Consequences

- A new scheduled job, `TimeTimesheetReminderJob`, needing the go-ahead before it's built.
- A **Worker** who never records is reminded once a day, each time about the day just gone.
