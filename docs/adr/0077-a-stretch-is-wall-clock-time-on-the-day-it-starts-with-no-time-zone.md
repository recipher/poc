# A Stretch is wall-clock time on the day it starts, with no time zone

A **Stretch** is stored as the **Worker** wrote it: a date, a start time and an end time, read off the clock where they worked, with no time zone and no instant in UTC. Time never converts it. The rules a **Timesheet** meets ask for each working day's local start and end, and Time has no zone for a **Worker**: a **Country** or **Region** can't give one, since Spain, the US, Mexico, Brazil and Australia each span several.

- **A night shift is one Stretch on the day it starts.** An end before its start is on the next day, shown `06:00 (+1)`. A **Stretch** is shorter than 24 hours and overlaps no other, including the day before's that runs past midnight. The next day's own need for a record is met only by a **Stretch** starting on it or **Not worked**.
- **Time worked is the wall-clock difference.** A **Stretch** across a daylight-saving change reads an hour out, twice a year; its start and end, the legal record, are right.
- **A day turns Missing once it is over everywhere**: from 12:00 UTC the day after, when it has ended in UTC−12. Until then it is unrecorded, not **Missing**. This is not [0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md)'s UTC day gone, which would turn a Mexican **Worker**'s today **Missing** at 18:00 local.
- **Today is the device's.** The Week sheet's today, and the dates it lets a **Worker** record, come from their browser. The server refuses only a date after today in UTC+14, and checks no times: a **Stretch** may end later today.

## Considered Options

- **A zone taken from the browser** with each **Stretch**: wrong whenever a **Worker** records yesterday from somewhere else, and nothing could check it.
- **A zone on each Worker**, set in Records: a new setting v1 has no other need for.
- **Splitting a night shift at midnight**: two working days where the rules see one, and the next day looks recorded before its own shift.

## Consequences

- The payroll work, if it needs exact hours across a daylight-saving change, must add a zone. Records made before then have none, though the date and **Country** settle it for **Workers** in a Country with one zone.
- Overlap and the 24-hour limit are checked across adjacent days, not within one.
