# Files announces what happened to a Transfer, never what was in it

Status: Proposed

Every other **App** announces its whole record, as it is and as it was before, so that others can keep a **Copy** and the Inbox can work out what happened ([0014](./0014-apps-share-data-by-events-into-copies.md), [0019](./0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)). An **Event** passes through queues, and a failed one is kept in one. **Erasing** a **Transfer** can't reach there, and its title or file names may name someone ([0113](./0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)). So **Files announces one named Event for each thing that happened, and none says what was sent.**

**An Event carries** ids, both sides' names, the **Legal Entity**'s name, how many files, dates, status and who acted. **It never carries** a title, message, file name, **File kind**, or a reason or note someone typed. That is all a **Notification** may say anyway ([0116](./0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md)).

| About                       | Events the Inbox tells someone of                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Transfer**                | available, refused, recalled, erased, reported, report answered, became a **Misdelivery**, given to a team, arrived with no team |
| Copies of a **Misdelivery** | asked to delete, can't confirm                                                                                                   |
| **File request**            | made, edited, cancelled                                                                                                          |
| Reminders                   | File request due soon, File request overdue, Transfer expiring, Report unanswered, copies still unanswered                       |

Everything else goes out as `Transfer updated` or `File request updated`, which only Files' own open pages hear: sent, first **Collected**, **Expired**, **Completed**, deletion confirmed, copies settled outside Files.

**An Event names the two sides, not people**, and the Inbox asks FGA who is on them ([0072](./0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)). Three are for particular people and carry that person's current email: a Transfer's sender, when it's Refused, recalled by someone else or about to expire; each person asked to delete copies; and each reminded to. There is one Event for each person asked, so a failed message is retried without telling the others again.

**Files keeps a row for each person who has used it**: their Auth0 id, name and email now. It is updated whenever they use Files, and by Settings' `Email changed` ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). A **Download** keeps the name and email as they were ([0114](./0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)), and this row says where to reach the person today. Files is the first **External App** to hear Settings.

**Open pages are nudged by id alone** ([0068](./0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)), on the one topic everyone in Files can hear.

## Considered Options

- **The whole record, as other Apps announce theirs**: one way of doing it, but titles and file names would sit in queues after an Erase.
- **`Transfer changed`, with what it was before**: the Inbox would work out what happened from a record with almost nothing in it, and one a deploy behind could misread a new kind of change. It ignores a named Event it doesn't know.
- **Everyone's email in each Event**: the Inbox wouldn't ask FGA, but the list would be fixed when it was sent and copied to every listener.
- **Finding a person's current email in Auth0 when it's needed**: nothing to keep, but Files would need to read every User on the tenant.
- **A Nudge topic for each side**: nobody would hear of others' records, but no App has one, and membership would have to be checked for each.

## Consequences

- No App can keep a Copy of Transfers from these Events. One that needs to needs a decision of its own. Home doesn't: it asks Files for counts as its page loads ([0108](./0108-home-reads-copies-first-and-streams-only-what-another-app-must-work-out.md)).
- Anyone with Files open could notice that some record changed, a Transfer still **Checking** included, but not whose or what. Opening its id says Not found.
- An Event does hold the names of its two sides, and sometimes one email. A **Worker**'s name in a failed Event outlasts an Erase, as it does in the record.
- Someone who has never opened Files is shown by email alone, unless they're a Worker: **Accounts**, **Operations teams** and **Payroll providers** keep their people by email. So who can open a Transfer often shows as emails.
