# Whether a day needs a Timesheet record is worked out when read, from Time off's dates

A day of a **Worker**'s **Timesheet** needs a record when their **Timesheet** is Required for it ([0075](./0075-a-timesheet-requirement-applies-from-a-date-the-one-dated-setting-on-a-policy.md)), it is a **Working day**, and **Standing** Time off doesn't cover both of its **Half days**. Nothing of that is stored: it is worked out when read, from the calendars as they stand and the Time off as it stands. A day is covered by the dates Time off runs between, and the **Half day** it starts or ends on, never by the counted days [0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md) stores.

A **Missing** day is a prompt, to the **Worker**, their reminders and their **Approvers**, not a figure a **Balance** or a past **Leave year** is built on, so it needn't stay as it was. Its record, the **Stretches** or **Not worked**, is what's kept.

## Considered Options

- **Coverage from the counted days** in `time_off_days`: Leave spanning a **Holiday** has no row for it, so removing the **Holiday** later would turn a day in the middle of the Leave **Missing**.
- **Storing which days needed a record**, fixed once gone, as 0066 fixes counts: another set of rows to write on every calendar, **Policy** and Time off change, to keep a prompt steady.

## Consequences

- A **Recount**, a change to the **Working week** (which has no dates) or to a **Holiday**, **Closure** or **Worked Holiday** can make a past day start or stop needing a record.
- **Requested** Leave covers its days. When it is **Declined** or **Cancelled**, or an **Open** **Absence** is given an end date, the days it no longer covers need a record again, and those gone turn **Missing**.
- Work recorded on a day of Time off, or on a day that isn't a **Working day**, is allowed and unflagged, and changes no Time off, count or **Balance**.
