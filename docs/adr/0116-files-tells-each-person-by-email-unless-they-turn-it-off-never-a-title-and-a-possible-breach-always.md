# Files tells each person, by email unless they turn it off, never with a title, and always of a possible breach

Most people on the other side of a **Transfer** rarely open the **Shell**, and its files go after 30 or 90 days ([0113](./0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)). An **In-app** **Notification** alone could reach them too late. But an email can't be taken back when its Transfer is **Recalled**, and what it says may be about someone's pay. So **Files' Notifications go by email as well unless a User turns that off, never say what was sent, and can't be turned off at all when they are about a possible breach.**

**No Notification carries a title, message, file name or File kind**, on either **Channel**. It says who sent or asked, how many files, the **Legal Entity** when it's for our staff, and any due date: "UK Operations sent you 2 files." It opens the record as it is now, so an old one may open a Recalled Transfer with no title. Our staff land on the record's own page, **Administrators** told of a **Misdelivery** included, as the list of them can open one only on the page of the list it's on. A **Counterparty** lands on the one page that holds all of theirs.

**Email is on by default for Files**, where [0032](./0032-notification-preferences-live-in-novu-one-workflow-per-app.md) has it off for every other **App**. A User may still turn off either Channel.

**Three kinds ignore preferences**, as the messages about an **Email change** do ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)): a Transfer being **Reported**, one becoming a **Misdelivery**, and being asked to delete copies. What follows from them, such as someone saying they can't confirm, and their follow-ups ignore them too.

**A whole side is told one person at a time.** The Inbox asks FGA who is on that side when it handles the Event ([0072](./0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)), and leaves out whoever acted. An **Operations team** with no members has **Administrators** told instead.

| Event                                               | Told                                                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Transfer becomes **Available**                      | Receiving side, saying if it answers a **File request**                                                             |
| Transfer **Refused**                                | Its sender, or the rest of their side if they've left it                                                            |
| **Recalled** once Available                         | Receiving side, without the reason, and the sender if someone else recalled it                                      |
| **Erased** while Available                          | Both sides                                                                                                          |
| File request made, edited or **Cancelled**          | The **Counterparty**. An edit says only that it changed, and the new due date if that moved                         |
| Given to another Operations team                    | The new team                                                                                                        |
| A Counterparty's Transfer arrives with no team      | Administrators, as nobody else can see it                                                                           |
| Reported                                            | Sending side and Administrators                                                                                     |
| Sending side says it was right                      | Receiving side and Administrators                                                                                   |
| Becomes a Misdelivery                               | Administrators                                                                                                      |
| Someone says they can't confirm they deleted copies | Administrators, without the note                                                                                    |
| Asked to delete copies                              | Each person still on the receiving side who made a **Download** of it, in place of the message that it was Recalled |

**Built so**: a sender who has left their side isn't told that someone else recalled what they sent, as they can't open it. Administrators told in place of a team are told why. An Administrator who is also on the receiving side is still told of a Misdelivery, as an Administrator: they can see every one. Someone on both of the lists told is told once, as one of their side.

Nobody is told of a Transfer being **Collected**, **Expired** or Recalled while **Checking**, nor of a File request being **Completed**.

**Reminders** are Events that Files' own job announces, each once ([0074](./0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)). They count calendar days, not **Working days**.

| When                                      | Told                                                                 | Unless                                                                          |
| ----------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 2 days before a File request is due       | The Counterparty                                                     | A Transfer has answered it, or it was made or moved with less than 2 days to go |
| The day after it was due, still Open      | The Operations team, and the Counterparty if nothing has answered it |                                                                                 |
| 7 days before a Transfer expires          | Receiving side and the sender                                        | It has been Collected, or is Reported                                           |
| 24 hours after a Report                   | Sending side and Administrators                                      | The sending side has answered                                                   |
| 2 days after being asked to delete copies | Each person who hasn't answered                                      | They have left that side, or an Administrator has settled their copies          |

A File request's two reminders are each sent once for each due date, so moving the date allows them again.

**Built so**:

- **A reminder that was missed goes at the next run**, after Maintenance or a failure. The first goes until the day the File request is due, and the one before a Transfer expires until its last day. The other three have no such end, so they go up to 7 days late and then never: the job doesn't tell everyone of what's long past when it first runs. **To do** still lists it.
- **An answer still Checking counts** for a File request, as the Counterparty has done their part. One asked for with exactly 2 days to go is reminded within the hour.
- **A Report is due its reminder 24 hours on**, and copies at the same time of day in the UK, 2 days on. One Reported again after an answer is reminded again.
- **Saying that they can't confirm is an answer**, so that person isn't reminded: Administrators have been told.
- **Files asks FGA who has left** as each Misdelivery's reminders go, all at once. Someone who comes back later isn't sent one.

**Someone who made a Download and has since left that side isn't messaged**, as they can't open Files to confirm. Administrators see them on the Misdelivery, with the email kept on their Download, and contact them outside Files.

**Entities tells people about membership**, under a **Notification preference** of its own:

- someone added to an Operations team or **Payroll provider**, that they now have access. This one always goes by email too.
- a team's other members, and the other Administrators, when an Administrator adds themselves ([0109](./0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)).
- Administrators, 14 days before memberships of a Payroll provider end, in one Notification for each provider ([0110](./0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)).

Administrators are also reminded 30 and 7 days before a Payroll provider's **Overseas basis** is due for review ([0118](./0118-files-go-to-a-payroll-provider-outside-the-uk-only-while-its-overseas-basis-is-in-force.md)).

The Administrator who started a **Bulk generation** is told each time it finishes or stops itself, and nobody else is.

Of the three about membership, the first two come from Entities' own Events for the team or provider, which carry its members before and after. The third is an Event of its own, one for each provider, saying how many end and when ([0074](./0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)).

Someone whose membership ends isn't told by us.

**Built so**: Email is off for Entities until a User turns it on, reminders included. A Notification opens what its reader can: someone added lands in the App their team's **Team kind** gives, Files for a **Payroll team**, as does a team's member who isn't an Administrator, since they don't see the team in Entities. Nobody is told of joining a Finance or Onboarding team, which gives nothing ([0123](./0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)). Those members don't see Entities' row in **Settings** either, so can't turn off being told that an Administrator has joined. Whoever acted isn't told, so an Administrator who adds themselves gets no message that they have access. A membership moved by an **Email change** tells nobody.

## Considered Options

- **Carrying the title, with a warning on the form**, as first decided: more useful in an inbox, but a recall hides the title in Files and can't reach an email already sent.
- **Email off until chosen**, as in every other App: consistent, but the people who most need telling are those least likely to find the setting.
- **Making every Files message mandatory**: someone on a busy team would have no way to quieten it, and would filter the ones about breaches with the rest.
- **One shared mailbox for a team or provider**: it outlives anyone's membership, and nobody can tell who read it.
- **A daily digest**: fewer emails for a busy team, but a new Transfer would wait up to a day. It may come if teams ask.
- **Letting someone who has left open one page, to confirm**: it breaks the rule that access follows who someone is now ([0111](./0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)).

## Consequences

- Files can't launch until production sends email, which needs a domain.
- The Inbox names the sender, so an email still shows that a **Worker** and our team exchanged something.
- Someone in a large team gets a message for each Transfer.
- A **Counterparty** turning Email off may miss files until they expire. The sender's warning at 7 days is the backstop.
- The 24-hour and 2-day follow-ups need a job that runs more often than daily.
- Being asked to delete copies is for named people, not a side, so its Event must say who, by the email they have now.
