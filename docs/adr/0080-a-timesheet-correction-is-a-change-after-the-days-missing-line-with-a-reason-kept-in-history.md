# A Timesheet Correction is a change after the day's Missing line, with a reason, kept in History

The research behind the **Timesheet** ([Europe](https://github.com/recipher/poc/issues/734), [the Americas](https://github.com/recipher/poc/issues/735), [elsewhere](https://github.com/recipher/poc/issues/744)) found that a record of time worked must not be changeable afterwards without trace (Spain, Poland, California), that a correction must say who made it and why (Australia reg. 3.44, South Africa, Japan), and that it must be kept for between 52 weeks (the Netherlands) and employment plus 10 years (Poland), some Countries counting from the **Leaving date**. So:

- **A Correction is a change to a day that already had a record** (**Stretches** or **Not worked**), made from 12:00 UTC the day after, when the day could turn **Missing** ([0077](./0077-a-stretch-is-wall-clock-time-on-the-day-it-starts-with-no-time-zone.md)). Before that, changing it is still entry, so a **Worker** who entered 09:00–17:30 at 10:00 may change it freely until the next midday. Recording a **Missing** day for the first time is late entry, not a Correction: its `added` Change shows when.
- **Every Correction needs a reason**, whoever makes it, kept on its Change, and marks the day **Changed**.
- **The Worker and their Approvers may correct**, `can_decide_time` ([0071](./0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)), so never on one's own record. Approvers may record a **Missing** day too. An Approver's Correction tells the **Worker**, with who and why. There's no contest or acknowledgement: a **Worker** who disagrees corrects it back, with a reason of their own.
- **No time limit**: any day within the **Worker**'s employment stays open, after their **Leaving date** too. An **Archived** **Worker**'s **Timesheet** is read-only for everyone until they're restored, as one turned Off is ([0075](./0075-a-timesheet-requirement-applies-from-a-date-the-one-dated-setting-on-a-policy.md)).
- **History is the tamper-evidence** ([0018](./0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)): each save of a day, entry or Correction, is one Change on that day, holding its whole set of **Stretches** and **Not worked** before and after, and the reason. `time_app` can't update or delete `history`.
- **Kept for good**, as the platform keeps every record: no per-**Country** retention setting and no purge. That meets every minimum found, whenever it's counted from.

## Considered Options

- **Every change after the first save is a Correction**: a **Worker** fixing a typo at 10:05 would owe a reason. The **Missing** line is the one Time already draws for "this day is gone".
- **A lock window** after which only an **Approver** may correct, or nobody: nothing the research found asks for one, and History already makes a late change visible. It can come later as a **Policy** setting.
- **A hash chain or signed records** over History: only Greece's work card, Brazil and Chile ask for more than an append-only record, and they're out of scope.
- **A retention period per Country, then a purge**: every Country is met by keeping for good, and erasure is a platform-wide question no **App** has answered yet.
- **A Worker accepting or rejecting an Approver's Correction** (Chile's 48 hours): a state on every day for a Country v1 can't be the record in.

## Consequences

- The Worker's **Notification** of an Approver's Correction is a new Event Time announces, for the Inbox.
- Timesheets grow without limit, and erasing a **Worker**'s, when that's asked for, waits for a platform-wide answer.
