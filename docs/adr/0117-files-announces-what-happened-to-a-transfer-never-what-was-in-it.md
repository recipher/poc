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

**Built so**: a Transfer that arrives with no team goes out as that alone, and not as available too. One that nobody else could see yet goes out as `Transfer updated` when it's recalled or given a team, as does one Erased once it had ended. `Transfer recalled` also lists the emails of those asked to delete copies, so that the Inbox tells each of them once. The people asked are those still on its **receiving side**.

**Files keeps a row for each person who has used it**: their Auth0 id, name and email now. It is updated whenever they use Files, and by Settings' `Email changed` ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). A **Download** keeps the name and email as they were ([0114](./0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)), and this row says where to reach the person today. It also keeps each email they've had since they first used Files, so that an Administrator finds their Downloads under any of them. Files is the first **External App** to hear Settings.

**Open pages are nudged by id alone** ([0068](./0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)), on the one topic everyone in Files can hear. A reminder changes no record, so it nudges nobody.

**The Assistant's Tools follow the same rule, but for File kinds.** What a **Tool** answers stays in a **Conversation** for up to 90 days after its last message, or goes to an **External agent**'s provider, and an Erase reaches neither. Outsiders write titles and messages too, so one could try to mislead the model. So Files offers two Tools, `find_transfers` and `find_file_requests`, to the **Assistant** and External agents alike:

- **They only look things up**, by the same data functions as the pages, so nobody finds more than Files shows them. Neither acts, and neither gives a download link, only one to the record's page, so a person starts every **Download**.
- **They never give** a title, message, file name, or a reason or note someone typed, nor who sent, asked for or downloaded something. There is none for Downloads or Misdeliveries, and `find_transfers` never says that a Transfer is a Misdelivery.
- **They do give File kinds**, unlike an Event. These come from a fixed list, both sides still see them after a recall or an Erase, and without titles they are what tells two Transfers apart.
- **`find_transfers` says whether the User can download it now**, and if not whether that's because it is **Reported** or its **Payroll provider** has no **Overseas basis** in force, since its status alone would still say Available.

**A page's own title never holds a Transfer's or File request's title, or a file name.** The Shell gives the open page's title and address to the Assistant with each message, and to **Trails** in a `Page viewed` Event ([0037](./0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). So the page is called "Transfer" or "File request", and shows the real title only in its body. Column filters are kept in the address, but the words of a search aren't.

## Considered Options

- **The whole record, as other Apps announce theirs**: one way of doing it, but titles and file names would sit in queues after an Erase.
- **`Transfer changed`, with what it was before**: the Inbox would work out what happened from a record with almost nothing in it, and one a deploy behind could misread a new kind of change. It ignores a named Event it doesn't know.
- **Everyone's email in each Event**: the Inbox wouldn't ask FGA, but the list would be fixed when it was sent and copied to every listener.
- **Finding a person's current email in Auth0 when it's needed**: nothing to keep, but Files would need to read every User on the tenant.
- **A Nudge topic for each side**: nobody would hear of others' records, but no App has one, and membership would have to be checked for each.
- **No Tools in v1**: less to build, but nobody could ask the Assistant whether something has arrived. And page titles would still have reached it.
- **Titles in the Tools**: the Assistant could find "the March payroll file", but its copy would outlast a recall or an Erase.
- **Tools that act**, such as making a File request or recalling a Transfer: a File request needs a free-text title, which [0094](./0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md) leaves to a decision of its own, and a wrong recall can't be undone.

## Consequences

- No App can keep a Copy of Transfers from these Events. One that needs to needs a decision of its own. Home doesn't: it asks Files for counts as its page loads ([0108](./0108-home-reads-copies-first-and-streams-only-what-another-app-must-work-out.md)).
- Anyone with Files open could notice that some record changed, a Transfer still **Checking** included, but not whose or what. Opening its id says Not found.
- An Event does hold the names of its two sides, and sometimes one email. A **Worker**'s name in a failed Event outlasts an Erase, as it does in the record.
- Someone who has never opened Files is shown by email alone, unless they're a Worker: **Accounts**, **Operations teams** and **Payroll providers** keep their people by email. So who can open a Transfer often shows as emails.
- A Conversation, or an External agent's provider, may keep that a **Worker** sent bank details, though never the details.
- Browser tabs and history can't tell two Transfers apart, and reloading a page loses its search.
- A User can still type or paste a title into a Conversation themselves.
