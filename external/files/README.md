# Files

Files is the fifth **External App**: a React Router App the Shell frames at `/files`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), as [Holidays](../holidays/README.md), [Entities](../entities/README.md), [Time](../time/README.md) and [Track](../track/README.md) are. It's where our **Operations teams** exchange files with **Payroll providers**, **Accounts** and **Workers** ([the glossary](../../docs/glossary/files.md), ADRs 0109 to 0118). It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks.

**What it does**: an **Operations team member** sends a **Transfer** to a **Counterparty**, and once it's checked it becomes **Available**, when its files can be downloaded, or **Refused**. A Counterparty's people do the same the other way. For our staff, `/` is [To do](#to-do), `/everything` lists every Transfer and **File request** they may see, `/transfers/new` sends one, and each has a page of its own, as each [Counterparty](#a-counterpartys-page-for-our-staff) does. A Counterparty has one page, `/your-files`, and sends from `/your-files/send`. At `/misdeliveries` an **Administrator** sees every **Misdelivery** and downloads a timeline of each, and at `/downloads` looks up one person's **Downloads**. A team asks for files with a **File request**, at `/requests/new`. What happens is [announced](#events-and-nudges), and open pages update themselves. It offers two read-only [Tools](#tools). The Inbox makes **Notifications** of its Events, and an hourly job sends [reminders](#reminders).

What every External App shares, its setup, running it, its database, its checks and its vendored `@poc/*`, is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Files' own.

**Something's gone wrong, or someone has asked?** [Files' runbooks](../../docs/development/files-runbooks.md) are for an Administrator in a hurry: a **Misdelivery**, an erasure request, an **Overseas basis** and leavers.

## Where things are

- **Routes**: `app/routes.ts`, each a module in `app/routes/`.
- **Files' data**: `app/data/files.server.ts`, `createFilesData` for one request's User, which every loader and action reads and writes through (`askFiles`). Each area's work is a module beside it:
  - `transfer-status.server.ts`, the moves from one **Transfer status** to the next, each with its **Change**, and `transfer-history.server.ts`, what a Change holds.
  - `team-now.server.ts`, which Operations team has a Transfer or File request now, and `administrator.server.ts`, whether the User is an Administrator. A team can change while someone acts, and the old one sees nothing from then on ([ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)), so whatever writes by what FGA said of a team locks the row, has `checkTeam` say that it's still that team's, and starts again when it isn't (`asTeamsMove`).
  - `sending.server.ts`, what Send checks, `recipient.server.ts`, whom it refuses, and `send-choices.server.ts`, what its form offers.
  - `connected.server.ts`, who is **Connected** to a **Legal Entity**, and who is to none.
  - `review.server.ts`, what to look at before sending, and `openers.server.ts`, who can open a Counterparty's files, or a Transfer.
  - `files-events.server.ts`, what's announced, and what an Event may say ([Events and Nudges](#events-and-nudges)).
  - `file-storage.server.ts`, how files get into storage, and `stored-files.server.ts`, those that are there.
  - `scan-results.server.ts`, what ends **Checking** ([Checking](#checking)), with `guardduty.server.ts`, the scanner's message, `file-scans.server.ts`, what it has said of each file, and `checks.server.ts`, the delayed checks and their times.
  - `downloads.server.ts`, handing a file over and what's kept of it, and `download-access.server.ts`, whether someone may have it now ([Downloading](#downloading)).
  - `person-downloads.server.ts`, one person's Downloads across every Transfer ([Looking someone up](#looking-someone-up)).
  - `recalling.server.ts`, taking a Transfer back, and `deleting-files.server.ts`, deleting the files of one that has ended ([Recalling](#recalling)).
  - `mistakes.server.ts`, saying a Transfer isn't for them, and the answer, with `reports.server.ts`, what was said, `deleting-copies.server.ts`, who has copies of a **Misdelivery** and what they've said of them, and `own-copies.server.ts`, those a Counterparty's person has to delete ([Mistakes](#mistakes)).
  - `misdeliveries.server.ts`, the Administrators' list of every Misdelivery and what's known of each ([Misdeliveries](#misdeliveries)).
  - `erasing.server.ts`, an Administrator taking away what a Transfer held, or a File request's title ([Erasing](#erasing)).
  - `reminders.server.ts`, who is due a reminder, and when ([Reminders](#reminders)).
  - `retention.server.ts`, deleting for good what's had its time ([When things end](#when-things-end)).
  - `transfer-reads.server.ts`, a Transfer's page for our staff.
  - `entries.server.ts`, Transfers and File requests as one list with what's hidden taken out, which `to-do.server.ts`, `everything.server.ts` and `counterparty-page.server.ts` read ([To do](#to-do), [Everything](#everything)).
  - `home-counts.server.ts`, how much waits for someone, for Home ([What Home reads](#what-home-reads)).
  - `finding.server.ts`, what the [Tools](#tools) find.
  - `own-side.server.ts`, which Counterparties someone is one of, `own-transfers.server.ts`, what those see, and `visibility.server.ts`, what of a Transfer each side sees ([A Counterparty's page](#a-counterpartys-page)).
  - `sending-to-us.server.ts`, what a Counterparty may send about, and whom it refuses, and `giving-team.server.ts`, an Administrator giving a Transfer to a team ([Sending to us](#sending-to-us)).
  - `file-requests.server.ts`, asking for files and a File request's page for our staff, `file-request-status.server.ts`, what's written to a File request, `own-file-requests.server.ts`, what a Counterparty sees of one, and `answers.server.ts`, the Transfers that answer it ([File requests](#file-requests)).
- **The send form**: `app/components/send-form.tsx`, its three steps: the recipient (`recipient-fields.tsx`, `counterparty-picker.tsx`), the files and words (`files-field.tsx`, `words-fields.tsx`) and the review (`send-review.tsx`, `review-warnings.tsx`), what it asks as it goes (`app/lib/use-review.ts`), and what Send does (`app/lib/use-send.ts`, `app/lib/upload.ts`).
- **Reading a Transfer**: `app/data/snapshot.server.ts` reads its status, files and History as of one moment, since the scanner may move it meanwhile.
- **Files' own check** of what's in a file: `app/lib/file-check/`, in the browser (`app/lib/problem-inside.ts`) and on the server alike ([Files' own check](#files-own-check)).
- **A download**: `app/components/file-download.tsx`, its button and message, and `app/lib/use-download.ts`, the hidden frame.
- **The local storage**: `storage/`, its container, bucket rules and scripts, and `scanner/`, the stand-in for GuardDuty.
- **The receiver**: `app/data/receive.server.ts` hands each Event on by its `source`, and does nothing else.
- **Copies**: `app/data/copies.server.ts`, and whose cached lists a change clears, `app/data/cached-lists.server.ts`.
- **People**: `app/data/people.server.ts`, called by the receiver and, through `app/lib/records-use.server.ts`, by the root's middleware.
- **The seed**: `db/seed.ts` runs one module for each area, `db/seed-copies.ts`, whose records are in `db/seeded-copies.ts`, then `db/seed-file-requests.ts` and `db/seed-transfers.ts`, whose records are in `db/seeded-transfers.ts`, locally alone.

## Who may use it

The vendored `appGate`, in the root's middleware, checks `can_view` on `app:files`, asked through Files' own read-only client, `FilesFga` (`app/lib/fga.server.ts`). Only an **Administrator** may view it on a deployed stage, as nothing there writes the tuples that let anyone else in. Isolation, the tests and e2e write their own. Anyone else sees Not permitted with “You don’t have access to this in Files.”, and when FGA doesn't answer, Files answers 503 with “Files couldn’t check your access” and Try again, never a refusal. `/auth/*` goes through without asking.

**Each Transfer** is seen by the members of the Operations team that operates its Legal Entity now, and by every Administrator. Reading its message, downloading its files, and sending, need `can_exchange_files` on that team, which an Administrator doesn't have unless they're a member ([ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)). To anyone else it's Not found.

One a Counterparty sent isn't shown to the team while it's Checking, though an Administrator sees that it's there. A Refused one is.

### A Counterparty's page

Someone is one of a Counterparty's people while they hold `can_exchange_files` on it ([ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)). `listOwnCounterparties` lists what they hold and then asks FGA about each one afresh, since the list may be minutes old: whoever leaves loses everything on their next request. It never goes by `can_view`, which would show an **Account Owner** their Workers' files, and an Administrator is one of a Counterparty's people only if they hold it like anyone else.

`/your-files` holds everything. First come any [copies to delete](#mistakes), then three lists, each with its own pages: **We need from you**, the Open [File requests](#file-requests), **For you**, and **You sent**, by anyone on their side. They have no page for one Transfer. `listOwnTransfers` reads only what they may see, so the server never sends the rest:

- **Our team's name, never our people's.** Of History they get each move's status and time, and never who made it, a reason, or a change of team. Of **Downloads** they get their own people's, by name, and whether ours has **Collected** what they sent.
- **One of ours only once it has been Available**, which `transfers.available_at` keeps. One Refused, or that ended while Checking, they never learn of.
- **Only the File kinds** of one of ours that's **Recalled**, a **Misdelivery** or **Erased**: no title, message, file name, size or Legal Entity. They're never told that it's a Misdelivery, only that it was taken back.

Someone on both sides has a Section for each. Which one they're in decides which side they send or download as, and History and the Download keep it.

## To do

`/` is what needs doing by our staff (`readToDo`), in groups that each have their own pages, and that show only while they hold something (`app/lib/to-do.ts`):

- **[Possible mistakes](#mistakes)**: what a Counterparty Reported and our side has to answer, each **Misdelivery** of ours that somebody has neither confirmed they deleted their copies of nor been settled for, and each of a Counterparty's whose copies the User has to delete themselves. An Administrator has every team's, and every Misdelivery whichever side sent it.
- **Transfers that need a team**, for an Administrator: Checking or Available, with neither a Legal Entity nor a team.
- **New files**: Available, sent to us, and not yet Collected.
- **File requests to complete or chase**: answered, or overdue.
- **Files about to expire uncollected**: sent by us, and within 7 days of their last day.

All but the first two are the work of the teams the User is a member of (`listHeld`), so an Administrator in no team has only those two. Everyone else is sent on to `/your-files`.

## What Home reads

Home's server asks `GET /home` for how much waits for its User here ([ADR 0108](../../docs/adr/0108-home-reads-copies-first-and-streams-only-what-another-app-must-work-out.md)), and shows a line for each count under Needs attention. **It answers with numbers alone**, never a title, File kind or name, in the shape of `@poc/tools/files-home` (`app/data/home-counts.server.ts`). Each is counted by what the page it opens lists, so the two never disagree:

- **`counterparty`**, for someone with any Counterparty: the files their side may download now and hasn't (`downloadRefusal`, so none that's Reported or waits for an Overseas basis), the Open File requests nothing sent answers yet, with how many are overdue, and the Misdeliveries they have copies of themselves. All their Counterparties are added together. `?account=<id>` leaves out every other Account's files and File requests, and nothing else.
- **`staff`**, for our staff: the possible mistakes on their [To do](#to-do), everything else on it, and the Misdeliveries to their teams that they have copies of themselves, which are among the possible mistakes too.

Someone who has said they can't confirm is still counted, as they're still asked. The endpoint takes [Home's credential](../../packages/auth/README.md#homes-credential) alone, through [`homeEndpoint`](../../packages/tools/README.md#what-home-reads) (`app/lib/home-endpoint.server.ts`), and refuses no User: one with nothing here gets `{}`. Being asked by Home isn't using Files, so it adds nobody to [`people`](#people). It answers 503 while the `HomeCredential` link is empty: Files reads that link only as it deploys, so deploy Files again once the platform first publishes it.

## Everything

`/everything` is every Transfer and File request the User may see, newest first, ten to a page. Its headings filter by type, who, Legal Entity and status, several at once, and say how many each choice would leave.

- **A status is the badge shown**: Available leaves out Collected, and Open leaves out overdue.
- **The filters and page are in the address**, and in the address of each record opened from there (`carriedSearch`), so that the Everything Section leads back to them.
- **The words of a search are posted**, never in the address ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)), so they go when the page does. Each word has to be in the title, who it's with or its Legal Entity. File names aren't searched.
- **What's hidden is taken out before anything searches or counts** (`entriesOf`): a title `isHiddenFrom` the User is null there, and a Transfer they may not know of isn't there, so neither a search, a count nor a filter's choices tell of it. `hiddenFrom` and `seenBy` are `isHiddenFrom` and `isSeenBy` for a query: change each pair together.

### A Counterparty's page, for our staff

`/counterparties/:type/:id` shows who there can open files, and everything exchanged with it that the User may see. It's Not found to someone who may see nothing that was. Ask for files and Send files open their forms with the recipient filled in, asking first which Legal Entity it's about if there are several.

Names of records other Apps keep, on this page and on a Transfer's and File request's, open them there for Administrators alone.

## Sending

### Whom to

The form has three steps, so that the wrong recipient is hard to pick ([ADR 0115](../../docs/adr/0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)). Nothing is chosen beforehand.

1. **Who**: a Legal Entity one of the sender's teams operates, then one of the Counterparties **Connected** to it, each with its email, Account and Country. A Worker or Account Connected to none is found by “Send to a worker or account with no legal entity”, which has the sender choose one of their own teams instead (`?legal-entity=none`). One whose Legal Entity is Archived isn't offered there: nothing new goes to them until it's restored or they're moved.
2. **Files**, each with its **File kind**, and the title and message. A Worker isn't offered a payroll input or result.
3. **The review**: the recipient, who can open it, and each file, with a button that names the recipient.

`POST /transfers/review` says who can open it, asking FGA's ListUsers through `FilesFga`, and warns of a first send to them, and of a file whose name holds the full name of another Worker of the same Legal Entity, Archived ones included. Which of ours count as sent is `countsAsSent`'s: not one Refused, Recalled or Erased, nor a **Misdelivery**. Warnings never stop a send. The form asks as soon as someone is chosen, and again for the review.

**Refused**, there, for each upload's link and on Send (`recipientRefusal`): a sender who isn't in the team, an Archived team, an Archived Counterparty or Legal Entity, a Counterparty no longer Connected, one with a Legal Entity sent to by team, a Payroll provider outside the UK with no **Overseas basis** in force ([below](#overseas-basis)), and one with no members. Send also refuses a payroll input or result to a Worker.

### Sending to us

`/your-files/send` is one step, with no review. It asks which Counterparty they're sending for, and which Legal Entity it's about, only when there are several, and shows the team it goes to. `toUsRefusal` checks each upload's link and Send: someone who isn't one of the Counterparty's people, an Archived Counterparty or Legal Entity, one they aren't Connected to, which covers a Payroll provider that no longer runs its payroll, and no Legal Entity chosen when they have one. What they already have stays.

A Worker or Account Connected to no Legal Entity sends without one, so it goes to no team. It waits for an **Administrator**, who gives it to a team on its page, and may move it later (`giveTeam`). Each is a **Change**. One with a Legal Entity can't be moved: it goes with whichever team operates that now, its past ones included.

### Overseas basis

A Payroll provider whose Country isn't the UK, Internal or External, is sent files, and its members download what we sent, only while it has an **Overseas basis** in force ([ADR 0118](../../docs/adr/0118-files-go-to-a-payroll-provider-outside-the-uk-only-while-its-overseas-basis-is-in-force.md)). `lacksOverseasBasis` (`app/lib/overseas-basis.ts`) decides, from the provider's Copy: a basis lasts to the end of its review date in UK time, and counts only for the Country it was judged for. `recipientRefusal` and `downloadRefusal` ask it each time, as nothing is announced when a review date passes.

- **Our staff** are told that an Administrator can record one, and an Administrator gets a link to its page in Entities.
- **Its members** still see each Transfer, and are told to ask the team. Its status and expiry date stay as they are, so recording a basis opens the downloads again.
- **Not checked**: what a provider sends us, which it may also download, and an Account or Worker abroad.

### The files

A file goes straight from the browser to storage, and nothing is kept until every one has arrived ([ADR 0112](../../docs/adr/0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)). On Send, for each file in turn, the page:

1. works out its SHA-256, and asks `POST /transfers/uploads` for a link. Files checks the sender, the recipient and the file first, so nobody uploads for nothing.
2. PUTs it to the link, which lasts 15 minutes and fixes its size, type and SHA-256, and writes once under a random key.
3. keeps the **receipt** that came with the link: which file it was, sealed by Files with a key derived from its sign-in secret, for that User alone, for 12 hours.

Then it hands Files every receipt. Files checks everything again, asks the bucket's list whether each file is there, and makes the Transfer, Checking, with its History, in one transaction. It asks the list, and not for the file's own details, because the bucket's policy refuses those to everyone until a file is tagged clean. That is also why it needs the receipts: the list has no type or checksum.

- **Limits**: 20 files a Transfer and 100 MB a file, in the formats of `app/lib/file-formats.ts`, by the name's extension.
- **The expiry date** is set as it's sent, from its **File kinds** (`app/lib/file-kinds.ts`), in UK time.
- **History** never holds the message, since an Administrator who can't read it reads History.
- **Page titles** are “Transfer” and “Send files”, never a Transfer's own, as the Shell passes them on.
- **On every stage but production**, each page warns never to send real files (`app/lib/stage.server.ts`).

## Checking

`scanResultsHandler` (`app/data/scan-results.server.ts`) ends a Transfer's **Checking**. It takes two messages, both from one queue on a deployed stage: GuardDuty's answer about one file, as [AWS documents it](https://docs.aws.amazon.com/guardduty/latest/ug/monitor-with-eventbridge-s3-malware-protection.html), and a **delayed check** of a Transfer. Either may come twice, late or out of order. So each only adds to what's kept and then works out afresh where the Transfer stands, and a move locks its row first.

| GuardDuty's answer                      | Means                                |
| --------------------------------------- | ------------------------------------ |
| `NO_THREATS_FOUND`                      | Clean                                |
| `THREATS_FOUND`                         | Refused, keeping the malware's name  |
| `UNSUPPORTED`, for `PASSWORD_PROTECTED` | Refused: it has a password           |
| `UNSUPPORTED`, for anything else        | Refused: we couldn't look inside it  |
| `FAILED` or `ACCESS_DENIED`             | No answer, so it's scanned once more |

- **Its times**: a Transfer is Checking for at least 2 minutes, whatever the answers. A file that failed, or has no answer at 15 minutes, is scanned once more. At 30 minutes a Transfer still Checking is Refused, and an answer after that is ignored. `deployedTimes` holds them, and no setting changes them on a deployed stage.
- **The first delayed check** is asked for in the transaction that makes the Transfer, so none is made that nothing would end. Each asks for the next before doing anything else.
- **`file_scans`** keeps the worst answer about each file, by its key in the bucket and not by its Transfer: a scan starts as a file arrives, and often ends before anyone presses Send.
- **Available** needs FGA: `transfer_openers` keeps everyone who could open the Transfer, on both sides, by email, and by name if Files knows it. While FGA doesn't answer, the message is tried again, until 30 minutes.
- **Refused** keeps why on each file that caused it (`fileRefusals`, in `app/lib/transfers.ts`), clears its message, then deletes every file, clean ones too. `files_deleted_at` says that it did. If deleting fails, the next message does it, or else the [hourly job](#when-things-end).
- **Files' own check** then reads each file itself, as [below](#files-own-check).

### Files' own check

A clean scan isn't enough: the scanner can't say that every protected file has a password, or that a file is what its name says. So `checkContents` (`app/lib/file-check/`) reads the few headers that do, once every file of a Transfer is clean and tagged so, since storage refuses to let it read one before. The send form asks the same of each file as it's added, and says why it can't go before uploading it.

| Refused as   | When                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `password`   | A PDF, Office file or ZIP is encrypted, even in part                                                                           |
| `mismatch`   | Its contents aren't its extension's format: a renamed file, a web page called `xls`, or a macro-enabled document called `docx` |
| `program`    | A ZIP lists a program, a script or a file that can have macros (`programs.ts`)                                                 |
| `unreadable` | It can't be parsed safely: cut short, damaged, over a limit, or a ZIP holding what its list leaves out                         |

- **Files are hostile**, so it reads up to 1 MB at a time and 128 MB in all of each, trusts no offset or length, and takes at most 10,000 entries in a ZIP, or in an old Office file. Nothing is unpacked but the list of parts in a `docx` or `xlsx`, in memory and up to 1 MB.
- **No answer is never a pass**: if a read fails, or the files of one Transfer take over 2 minutes (`ownCheckLimit`), it throws, and the message is tried again until 30 minutes. In the browser, such a file goes on to be checked by Files.
- **A PDF that opens freely but limits printing or editing** is encrypted too, and is refused: only decrypting it would tell the two apart.
- **What it lets through**: a ZIP inside a ZIP, which it doesn't open, and old macros in an `xls` or `doc`, which are the scanner's to judge. Of a CSV, text or XML file over 2 MB it reads eight pieces, from the first to the last.

On a deployed stage, `FilesScanResultsSubscriber` (`db/scan-results.ts`, declared in `infra/scan-results.ts`) takes both messages from `FilesScanResults`, one at a time. GuardDuty puts its answers on the AWS account's default bus, which every stage shares, so a rule takes those about this stage's bucket alone. A message that fails five times, or an answer the rule can't deliver, goes to `FilesFailedScanResults`, kept 14 days. **Nothing raises an alarm when one does.** A Transfer whose last delayed check is there stays Checking until it's redriven. The Lambda logs each answer, by the file's random key. It keeps none about a file Files didn't name, such as GuardDuty's own test object.

### The stand-in scanner

Off deployed stages, `scanner/` plays GuardDuty and the queue. `scanner/run.ts` runs it beside Files' dev server, so `npm run dev`, Isolation and e2e all have it. It finds each Transfer that's Checking, those from before it started included, reads its files, tags each as GuardDuty does, and calls the real handler with GuardDuty's message. It goes by a file's contents, never its name:

| The file                                                      | Its answer           |
| ------------------------------------------------------------- | -------------------- |
| Holds [EICAR](https://www.eicar.org), the harmless test virus | Infected             |
| Its first line is `Scan: can't scan`                          | `UNSUPPORTED`        |
| Its first line is `Scan: failed`                              | `FAILED`, both times |
| Its first line is `Scan: no answer`                           | None, both times     |
| Its first line is `Scan: failed then clean`, say              | One for each scan    |
| Anything else                                                 | Clean                |

It takes shorter times, which are its own (`scanner/scanner.ts`):

|             | At least | Second scan | Refused |
| ----------- | -------- | ----------- | ------- |
| Development | 10 s     | 30 s        | 60 s    |
| e2e         | 2 s      | 5 s         | 10 s    |

## Downloading

A file is handed over by a link that storage honours for 60 seconds, and never before its **Download** is kept ([ADR 0112](../../docs/adr/0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md), [ADR 0114](../../docs/adr/0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)). The page asks `POST /transfers/files/:fileId/download`, saying which side the User acts as, since someone may be on both. `downloadFile` then:

1. asks FGA whether they're on that side now, as a change is asked, so that someone just removed doesn't get in.
2. locks the Transfer against a recall, asks `downloadRefusal` whether that side may have its files, and adds the Download, all in one transaction.
3. once that has committed, signs the link, which saves the file under its own name whatever its format.

**`download-access.server.ts` holds every rule on who may download what now**: `isOnSide`, which FGA answers, and `downloadRefusal`, for the rest. The page offers a download by the same rule. A Transfer past its last day in UK time is refused, whatever its status says. A Counterparty isn't told that one of ours is Checking or Refused: it's told what someone with no access is.

The page opens the link in a hidden frame. A file never loads as a page, so a frame that loads one holds storage's error:

| Case                                                       | What it says                                                                                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It works                                                   | “Your download should have started. If it hasn’t, try again.”                                                                                           |
| Storage refuses, or the Download couldn’t be kept          | “The file couldn’t be downloaded. Try again.”                                                                                                           |
| It’s Reported, and they’re on its receiving side           | “Someone on your side said this isn’t for you, so it can’t be downloaded until the sender answers.”                                                     |
| The Transfer is Recalled, Expired or Erased                | “This Transfer is no longer available.”                                                                                                                 |
| They’re not on that side, or can’t use Files at all, now   | “You no longer have access to this file.”                                                                                                               |
| It’s to a Payroll provider with no Overseas basis in force | “You can’t download this for now, as we have no current legal basis on record for sending files to your country. Ask the operations team that sent it.” |
| Their Session has ended                                    | “Your session has ended. Sign in again to download this.”                                                                                               |

- **The link** works for whoever holds it, so it's never shown, logged or kept.
- **`downloads`** holds the file, the time, the side, the User's id, name and email as they were, and their network address and browser. `files_app` may add one and never change or delete it. The address and browser go after a year ([When things end](#when-things-end)). CloudFront gives the server the address (`app/lib/viewer-address.ts`), so none is known locally.
- **Who sees them**: our staff see every one, with names, on the Transfer's page. A Counterparty may see its own people's alone (`readDownloads`). Addresses and browsers go to Administrators only.
- **Collected** is worked out from them, and counts only the side a Transfer is to.
- **A refusal** is only a line in the server's log, with the file's id, the User's and why. `logsRefusedDownloads`, before the App gate, logs those the gate refuses.

### Looking someone up

At `/downloads`, the Downloads Section, an **Administrator** looks up one person's Downloads in every Transfer, newest first, between two days in UK time ([ADR 0114](../../docs/adr/0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)). Nobody else sees the Section, and the page and its data refuse them, whoever they are in FGA (`isAdministrator`).

- **By any email they've had**: `findPeople` looks in `people.known_emails`, and at the emails Downloads were made under, then reads by Auth0 id. An email that has been several people's asks which. One they had only before they first used Files, and that no Download holds, finds nobody, since Files keeps nothing about anyone who hasn't used it.
- **The email is posted**, never in the address, which holds the person's Auth0 id and the dates: the Shell gives a page's address to the Assistant and to Trails ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)).
- **An Erased Transfer** has neither a title nor file names left to show.

## Recalling

Anyone on the side that sent a Transfer may take it back while it's Checking or Available, for a reason and with an optional note, and an Administrator may when that side is ours ([ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md), [ADR 0115](../../docs/adr/0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)). Both sides' pages ask `POST /transfers/:transferId/recall`, saying which side the User acts as. `recallTransfer` then:

1. asks FGA whether they may, `can_recall_files` for our side and `can_exchange_files` for a Counterparty's, and who can open the Transfer.
2. locks it, so that a scan result or a Download comes wholly before or after, makes it Recalled, clears its message, keeps who could open it, and asks for a delayed check in a minute's time, all in one transaction.
3. once that has committed, deletes its files.

- **If deleting fails**, or the server stops first, the delayed check does it, on the queue of scan results, which tries it again. Off deployed stages the stand-in scanner looks for files left behind. Whatever that leaves, the [hourly job](#when-things-end) deletes. If the queue can't be reached, the recall still goes ahead.
- **The reason and note** are on the Transfer (`recall_reason`, `recall_note`) and never in History. Only its sending side and Administrators are told them.
- **One that's Reported** can't be recalled as no longer needed: its sending side answers whether it was a [mistake](#mistakes) instead.
- **Its receiving side** never learns of one recalled while Checking. Of any other it sees that it was Recalled and when, its File kinds and its own side's Downloads. `isHiddenFrom` decides that for both sides. For our members, `readTransfer` also takes the title and file names out of its History, keeping only the fields it names. They still see which Counterparty and Legal Entity it was with. An Administrator still sees everything but the message, which is gone.

## Mistakes

Either side may raise that a Transfer went to the wrong place or held the wrong file ([ADR 0115](../../docs/adr/0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)). Both sides' pages ask `POST /transfers/:transferId/mistake`, saying what they do (`act`) and, but for an Administrator who settles copies, which side they act as (`app/lib/mistakes.ts`):

| `act`           | Who                                              | What it does                                                                                                  |
| --------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `report`        | Anyone on its receiving side                     | “This isn’t for us”: makes one that's Available or Expired **Reported**, which stops that side's downloads    |
| `right`         | Whoever may [recall](#recalling) it              | Answers that it was right, which opens it again. Its expiry date doesn't move                                 |
| `mistake`       | Whoever may recall it, Reported or not           | Recalls one that still can be, for that reason, or marks one that has ended a Misdelivery, whose status stays |
| `deleted`       | Each person on its receiving side who downloaded | Confirms that they deleted their copies of a Misdelivery and passed none on                                   |
| `cannotConfirm` | The same                                         | Says that they can't, with a note of why. They may still confirm later, and both are kept                     |
| `settle`        | An Administrator, on neither side                | Marks one person's copies settled outside Files, with a note of how. They may still confirm later             |

- **A Misdelivery** is a recall for a reason of `mistakeReasons`, or one marked later, if it ever became Available (`misdelivery_at`). It's hidden from its receiving side as a recalled one is, by the same `isHiddenFrom` and `hiddenFrom`, and an answer to a File request that's one no longer counts.
- **Being Reported** is `reported_at`, on the Transfer rather than on the report alone, since a Download locks that row. It's only while the Transfer is Available or Expired (`isReported`): one Erased since waits for nobody.
- **Who has copies** is worked out from Downloads, by Auth0 id, so that someone whose email changes is still asked. `copiesLeft`, in a query, and `isDone`, of one person, say who has neither confirmed nor been settled, and every to-do list goes by them.
- **Someone who has left the side** can't answer. `reachable` asks FGA who is on it now, by the email each has now, and whoever isn't shows as “Contact outside Files”, with that email. An Administrator then settles their copies.
- **Who sees what**: the sending side sees who hasn't answered or can't confirm, and that someone's copies were settled, and only Administrators read why or how. A Counterparty sees how many of our people, never who. What a report or its answer says is for both sides until the Transfer is hidden, and then not for its receiving side.
- **Kept as evidence**: each report, answer, confirmation and settling holds its author's name and email as they were, and `transfer_openers` keeps everyone who could open the Transfer whenever it's Reported, recalled or marked. So all of those need FGA. Files' code only ever adds to `transfer_copy_answers` and `transfer_copy_settlements`, though its role could change one, unlike a Download. In History a Change says that it was Reported, answered or marked, never the reason or what was written, and neither a confirmation nor a settling is a Change.

### Misdeliveries

At `/misdeliveries`, the Misdeliveries Section, an **Administrator** sees every one, whichever side sent it, the latest first, and how many Transfers are Reported and may become one. Nobody else may: the page, each function and the timeline are Not permitted to them. `?id=` opens one to who downloaded it, who could have opened it, and its timeline.

**The timeline** (`readMisdelivery`) puts in order when it was sent, became Available, was Reported, answered, recalled or marked, each Download by either side, each confirmation and each time someone couldn't, and what was settled, with what people wrote. `GET /misdeliveries/:transferId/timeline` gives it as a text file (`timelineText`), with the people of both sides who could open it at each moment they were kept.

- **It leaves out where a Download was asked for from**, which Files clears after a year and a saved file would outlast. Administrators see it on the Transfer's page and in [Downloads](#looking-someone-up).
- **Once it's Erased** the timeline has everything but its title, file names and what anyone wrote before, so the Erase dialog offers it first.
- **A title, file name or note** may be an outsider's, so none can start a line that reads as one of Files' own.
- **It assesses nothing**: whether to report the breach is decided outside Files.

## Erasing

An **Administrator**, and nobody else, may Erase a Transfer for good, whichever side sent it and whatever its status, or the title of a File request once it's Completed or Cancelled ([ADR 0113](../../docs/adr/0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)). Their page offers it, says what will go and warns that the report of a misdelivery may need the title and file names, offering a Misdelivery's [timeline](#misdeliveries) to download first, then asks `POST /transfers/:transferId/erase` or `POST /requests/:fileRequestId/erase`, with a reason. Files asks FGA again whether they are one.

| Goes, from every Change too                                                                                                                                                                         | Stays                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The title, message, file names, the notes of a recall, a report, its answer, a Misdelivery, of who couldn't confirm and of whose copies were settled, each file's SHA-256, and the files themselves | Both sides, who sent it, File kinds, sizes, formats, dates, who made each Change, Downloads, who could open it, who Reported it, answered, confirmed and was settled, why a file was Refused, and the reason |

- **The SHA-256 goes** because it would prove that a copy, or a guess at what a file held, is that file. **A malware's name stays**, in `file_scans`, on the file and in History: it's the scanner's own name for it, and nothing of the sender's.
- **All in one transaction**, which locks the Transfer first, so that a scan result, a recall or a Download comes wholly before or after. Then its files are deleted, and tried again as after a [recall](#recalling).
- **As `files_erasure`** (`db/erasure-role.ts`), through `FilesErasureDatabase`, which Files' server connects to only to Erase. It's the only role that may change a Change, in `before` and `after` alone. It deletes nothing, and can't read a message, a file's name or a person. `db/roles.test.ts` holds it to that. A new column or field of History that could name someone has to be cleared in `erase` or `cleared`, and granted here: `erasing.test.ts` looks for what was sent in every column of every table, so give what it sends one of those too.
- **The reason** is for our staff alone, and stays as long as the record. It's on the record (`erase_reason`) and never in History, so the form asks for it without personal details.
- **Both sides see that it was Erased**, but never one they hadn't been told of (`isSeenBy`): one of ours that never became Available, or one sent to us that ended while Checking. `erased_from` keeps the status it had, as our members had seen one that was Refused.
- **One that's Erased may still be marked** a Misdelivery, and its copies are still asked about. What somebody writes then is written after the Erase and stays until the record goes, as an Erase's own reason does.
- **A File request and its answers** are erased apart. Each may hold the same name, and each one's dialog says so. An Erased Transfer no longer counts as an answer.

## When things end

`FilesHourlyJob` (`db/hourly-job.ts`, declared in `infra/hourly-job.ts`) sends the [reminders](#reminders) that are due, then ends whatever has had its time, for good, at five past every hour on a deployed stage ([ADR 0113](../../docs/adr/0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)). Each of its `steps` is a function of `app/data/reminders.server.ts` or `app/data/retention.server.ts`, and a new hourly task is another. In order, after the reminders, it:

1. makes each Available Transfer whose stored expiry date is over, in UK time, **Expired**: a Change by System, which clears its message. Downloads stopped as the day ended, whatever the job does.
2. deletes the files of each Transfer that has ended with them left: Expired, or Refused, Recalled or Erased when deleting them failed (`deletedAtOnce`).
3. deletes each upload over 24 hours old that no Transfer names. The receipt a Transfer is made with lasts 12 hours, so none is still on its way to being sent. It touches only keys Files makes (`isFileKey`), and so nothing GuardDuty keeps in the bucket.
4. clears the network address and browser of each Download after a year.
5. deletes each Transfer's record six years after it was sent: its Downloads, who could open it, what was said of a mistake and of copies, whose were settled, what the scanner said of its files, its files' rows and its History, all in one transaction.
6. deletes each File request's record, with its History, six years after it was Completed or Cancelled. An Open one never goes.
7. publishes the outbox, as `files_app`, so that the reminders go and open pages show what Expired ([Events and Nudges](#events-and-nudges)).

- **A year and six years end as an expiry date does**, with the last day in UK time: what was sent at any time on 10 January 2027 goes as 10 January 2033 ends. For 29 February that's 28 February in a year without one (`keptFrom`).
- **It's safe to run twice or cut short**: each step finds afresh what's due, takes one record at a time and locks a Transfer to expire it. One that fails holds up no other, and the run then fails, so that it shows. The next run makes up whatever was missed. A record's files always go before the record.
- **It connects as `files_retention`** (`db/retention-role.ts`), the only role that may delete a record, through `FilesRetentionDatabase`, which Files' server never has. It uses `files_app` for the reminders, which say who is on each side, and for the last step, as `files_retention` only adds to the outbox. The role can't read a title, a message, a file's name or a person, or change a Change. `db/roles.test.ts` holds it to that.
- **A table that hangs from a Transfer or a File request** has to be added to `deleteTransferRecords` or `deleteFileRequestRecords`, and to the role. A test fails until you do.

**By hand**: `npm run hourly-job` runs it once on the local database and bucket, never a deployed stage's, and `npm run hourly-job -- 2033-01-05` as at noon on that day, which deletes for good whatever would have gone by then. It leaves the outbox for Files' next write, reminders due by then included. `sst dev` never runs it. Run `npm run db:migrate` first, which makes the role, and `npm run fga:dev` at the platform's root.

## Reminders

The [hourly job](#when-things-end) announces five, each once, for the Inbox to tell people of ([ADR 0116](../../docs/adr/0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md), whose second table says who, and [ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)):

| Event                        | Goes                                                                                          | Until                  | Its mark                                |
| ---------------------------- | --------------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------- |
| `File request due soon`      | From 2 days before, unless something has answered it, or it was made or moved with less to go | The day it's due       | `file_requests.due_soon_reminded_for`   |
| `File request overdue`       | The day after it was due, while it's Open                                                     | 7 days late (`lateBy`) | `file_requests.overdue_reminded_for`    |
| `Transfer expiring`          | From 7 days before its last, unless it's Collected or Reported                                | Its last day           | `transfers.expiry_reminded_at`          |
| `Transfer report unanswered` | 24 hours after it was Reported                                                                | 7 days late            | `transfer_reports.reminded_at`          |
| `Copies unanswered`          | 2 days after they were asked, for each person still there who has said nothing                | 7 days late            | `transfers.copies_reminded_at`, for all |

- **The mark commits with its Event**, and is no Change. Each looks for what's inside its window and not yet marked, so a run that was missed is made up, and what's long past when the job first runs is left alone. The row is locked and asked about again first, so nobody is reminded of what was answered a moment before.
- **A File request's marks are the due date each was for**, so moving the date allows both again. `due_on_moved_at` says when it moved.
- **Someone who can't confirm has answered**, so isn't reminded. Nor is someone settled, or who has left (`reachable`), which the job asks FGA. When FGA doesn't answer, that Misdelivery waits for the next run.

## File requests

An Operations team member asks a Counterparty for certain File kinds, with a title and, if they like, a due date ([the glossary](../../docs/glossary/files.md)). It's seen as a Transfer is: by the team that operates its Legal Entity now, or the one that asked where there's none, and by every Administrator. **Asking, editing, completing and cancelling are its team's members' alone**, never an Administrator's who isn't one. Each is a Change. Only its File kinds, title and due date can be edited, and only while it's Open.

- **Whom**: anyone who could be sent something new (`askingRefusal`), so nobody Archived or not Connected, and no Payroll provider with no members. Its Overseas basis isn't asked about, as only sending is refused for that ([ADR 0118](../../docs/adr/0118-files-go-to-a-payroll-provider-outside-the-uk-only-while-its-overseas-basis-is-in-force.md)).
- **Its Counterparty** sees it under “We need from you” while it's Open, from the team and never from a person.
- **Overdue** is worked out from the due date, in UK time (`isOverdue`), and kept nowhere.
- **From its page**, “Send them files” opens the send form with the recipient filled in. The address of either form can name one (`withRecipient`).

**Answering** is sending to us at `/your-files/send?request=…`. The request says whom it's from, what it's about and which File kinds, so the form asks none of that, and gives each file its kind when only one is wanted. Send is given the request's id alone, and takes the rest from the request (`answerEnds`). An Archived Counterparty or Legal Entity, or a Payroll provider that no longer runs its payroll, may still answer ([ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)). Someone who isn't one of the Counterparty's people now may not. Nor may anyone once it's closed, even with files already uploaded: Send locks the request as it makes the Transfer.

**Any number of Transfers may answer one, and none completes it.** `countsAsSent` says which count: not one Refused, Recalled or Erased, nor a **Misdelivery**. Each side goes by the answers it may know of, so its team isn't told of one still Checking, though the Counterparty and an Administrator are.

## Tools

Files offers the Assistant and **External agents** two **Tools** that only look things up ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md), [The Assistant's Tools](../../docs/external-apps.md#the-assistants-tools)), in `app/tools/`, one file each, served by `endpoints.server.ts` at `/tools` and `/tools/<name>` behind the root's middleware. Whoever may view Files may use them.

- **`find_transfers`** gives a Transfer's direction, the names of the side it's from and the side it's to, Legal Entity, status, number of files, File kinds, when it was sent, its last day, when it was first Collected, whether this User can download it now and, in words a reply can use, why not, and a link. It filters by the Counterparty's and the Legal Entity's names, direction, status, File kind, and when it was sent or ends.
- **`find_file_requests`** gives a File request's Counterparty, Legal Entity, File kinds, status, due date, whether it's overdue, how many Transfers have answered it, and a link. It filters by the same names, status, File kind and due date.

**Both find everything the User's own pages show them, and no more** (`finding.server.ts`): what `entriesOf` has for our staff, and what `/your-files` has for a Counterparty's people, once each for someone who is both. Received and sent are from the User's own side, a Counterparty's where they're one of its people. The link is to the record's page, or, for a Counterparty's person, to the page of their list that has it or to where they answer.

**Never given**: a title, message, file name, reason or note, who sent, asked for or downloaded something, a download link, or that a Transfer is a **Misdelivery**, to anyone. Nor may anything else tell its receiving side of one:

- **The Legal Entity** of what a Counterparty was sent goes once it's Recalled, Expired or Erased, and a filter by it no longer finds it. Its page hides it on a Misdelivery that had Expired, and not on any other, so the Tool leaves it out of both.
- **How many have answered a File request** (`answersLeft`) goes by status alone, so an answer marked a Misdelivery after it Expired still counts, though `countsAsSent` leaves it out.

A filter or a field added to either has to pass `find-transfers.test.ts`, which compares everything a receiving side finds before and after one is marked.

- **Committed for the platform's live checks**: `app/tools/tools.json` and `examples.json`, held true by `committed.test.ts`. After changing a Tool, run `npx vitest run app/tools/committed.test.ts -u` and add or correct its examples.
- **By hand**: `npm run tool -- find_transfers '{"direction":"received"}' --as alice@example.com`, from this directory ([Running a Tool by hand](../../docs/development/local.md#running-a-tool-by-hand)).

## Storage

`FilesStorage` links the bucket. Under `sst dev`, and so in Isolation, in `npm test` and in e2e, it's in [RustFS](https://rustfs.com), pinned in `storage/compose.yaml`, in a container of Files' own: Compose project `poc-files-storage`, on port 9186 of this machine alone. `npm run dev` starts it in its `Storage` pane.

| Bucket         | For                     | Made by                                         |
| -------------- | ----------------------- | ----------------------------------------------- |
| `files`        | `sst dev` and Isolation | `npm run storage:up`                            |
| `files-e2e`    | e2e                     | `e2e/storage.ts`, afresh each run               |
| `files-test-…` | one test file           | `testStorage()`, which drops it after the tests |

`storage/bucket.ts` holds each local one's rules: CORS for Files' own pages, and the policy that nobody reads a file not tagged clean, but the stand-in scanner, which the local policy knows by its user agent. Run `npm run storage:up` again if the scanner says Access Denied: a bucket made before the scanner has the older policy. Both `storage:up` and e2e put the seeded Transfers' files there (`storage/seeded-files.ts`). Until they're there, downloading one says that it couldn't be. The seeded Checking ones last only until the stand-in scanner runs: they become Available, or Refused if it starts too late for them or their files aren't there. `npm run storage:down` stops the container, and with `-- -v` deletes its files too. Neither touches the platform's containers.

### On a deployed stage

`infra/storage.ts` declares a private S3 bucket of the stage's own, encrypted with its own KMS key, `FilesKey`, and scanned by GuardDuty ([ADR 0112](../../docs/adr/0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)). A personal stage has none of it.

- **Its policy** (`deployedBucketPolicy`) refuses everyone what isn't over HTTPS, reading a file GuardDuty hasn't tagged clean, and tagging a file at all, but for GuardDuty's role. Whoever runs the AWS account is refused too, though they could change the policy.
- **Nothing brings a deleted file back**: no versioning, Object Lock or backup. The hourly job deletes files, and a lifecycle rule deletes any over 95 days old.
- **`FilesStorage` grants nothing.** Each Lambda is given only its own actions, in `infra/storage-access.ts`.
- **`FILES_SCANNER=off`** in `.env.<stage>`, for a deploy by someone whose AWS access can't make GuardDuty's plan, leaves that plan out and nothing else. No file is ever tagged clean, so none can be downloaded, and each Transfer is Refused after 30 minutes. Production refuses to deploy with it. To turn scanning on, remove the line and deploy again. The plan needs `iam:PassRole` to `malware-protection-plan.guardduty.amazonaws.com` ([AWS's example](https://docs.aws.amazon.com/guardduty/latest/ug/enable-malware-protection-s3-bucket.html)).
- **To cut off every file at once**, disable `FilesKey`. Enabling it brings them back.
- **Production** keeps the bucket, its rules and its key if the stage is removed. Any other stage's are deleted with their files, so no other stage may hold a real one. Production also has `FilesTrail` (`infra/trail.ts`), CloudTrail's record of every request for a file, in a bucket where each log is locked for a year. **Nobody can empty that bucket early**, or delete it until its last log is a year old ([ADR 0114](../../docs/adr/0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)).

### Checking a deployed stage's storage

`npm run storage:check` (`storage/check.ts`) tries what only AWS can prove, with made-up files, on `qa` alone: it refuses production and every other stage. **Run it before Files is first released, and again whenever its storage or scanning changes**: `infra/storage.ts`, `infra/scan-results.ts`, `storage/bucket.ts`, how links are signed, the formats or sizes Files takes, or the AWS provider's version. Run it from `external/files/`, with the AWS credentials you deploy with:

```sh
npx sst shell --stage qa -- npm run storage:check
```

It says what it will do and asks before doing it. It then checks:

- **A signed upload**: S3 takes the file signed for, once, and nothing with another SHA-256, size or type.
- **Scans**: how long each takes, up to a file of 100 MB, that each file is tagged, and that each answer reaches the Lambda.
- **Answers**: the EICAR test virus is found, and a file of each format isn't refused for nothing.
- **Files with a password**: which GuardDuty spots, and that Files' own check refuses the rest. GuardDuty [tries common passwords](https://docs.aws.amazon.com/guardduty/latest/ug/s3-malware-protection-capability.html), so it may open the `protected` ones and call them clean. The `strong` ones say what it spots.
- **A second scan** of a file scanned already, asked for as you, not as the Lambda.
- **The policy, KMS and the bucket's settings**, and that the stage's rule takes its own bucket's answers alone.

It takes a few minutes, or up to an hour if scans don't come, and exits with 1 if anything failed. Its files are all under `storage-check/`, belong to no Transfer, and are deleted at the end, after Ctrl-C too. If it's killed, the next run deletes them once they're an hour old. Files mustn't be under Maintenance, which holds the answers back.

- **If GuardDuty itself is on in the AWS account**, the test virus raises a finding for each of its two files. Tell whoever watches them first.
- **It signs links and reads as you**, so it can't show that Files' server and Lambda have the permissions they need. Sending a Transfer in the browser, seeing it become Available and downloading it does.

## Copies

`FilesSubscriber` hears Worker's, Account's, Entities' and Settings' Events on the platform's Bus through `FilesEvents`, a buffered queue with `FilesFailedEvents` as its dead-letter queue ([Hearing the Bus](../../docs/external-apps.md#hearing-the-bus)), and hands each to `receive(db, event)`. Six Copies fill from them ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)), each with the record's id, `version` and whether it's **Archived**:

| Table                     | Copy of              | Holds                                                                              |
| ------------------------- | -------------------- | ---------------------------------------------------------------------------------- |
| `worker_copies`           | **Worker**           | name, email, Country, Account, Pay group                                           |
| `account_copies`          | **Account**          | name, Country, Owner's and members' emails                                         |
| `legal_entity_copies`     | **Legal Entity**     | legal name, Country, Account, Operations team, Payroll provider                    |
| `pay_group_copies`        | **Pay group**        | Legal Entity, its own Payroll provider if it names one                             |
| `payroll_provider_copies` | **Payroll provider** | name, kind, Country, members' emails, Overseas basis (its Country and review date) |
| `operations_team_copies`  | **Operations team**  | name, Team kind, members' emails                                                   |

- **In version order**: a higher `version` wins and nothing is ever deleted, so a repeat or a late, older Event changes nothing. No Copy has a foreign key, as any may arrive before another.
- **An Operations team's Team kind** decides whether it's offered: only a **Payroll team** can send, ask for files or be given a Transfer, and the server refuses any other ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)). A team announced without one counts as Payroll. The migration that added it set every held team's `version` to 0, so on a stage that already had Files, run Entities' `npm run announce` after that deploy to fill the kinds in.
- **An Event that names no members**, from a publisher a deploy behind, leaves those held. One that names no Overseas basis is kept as none, so a file is never sent on a basis nobody confirmed.
- **Emails are never asked who may open what**: FGA alone says that. They're kept, lowercased, to clear people's cached ListObjects answers (`list_cache`, [ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)). A Worker, Account, Payroll provider or Operations team Event that changes its Copy clears the lists of everyone on it before and after, from the Copy and from the Event's `before`, in the same transaction. An `… announced` one clears nothing: it changes nobody, and a refill would send everyone back to FGA at once.

## Events and Nudges

Files announces what happened to a **Transfer** or **File request**, and never what was in it ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)). Each write adds its Event to the outbox in its own transaction, by `app/data/files-events.server.ts`, and publishes it once that commits. Their shapes are in [`@poc/events`](../../packages/events/README.md#files-events). The Inbox turns them into Notifications, and [its README](../../packages/inbox/README.md#a-transfer-or-file-request) says whom it tells.

- **None carries** a title, message, file name, **File kind**, reason or note. `files-events.test.ts` has Files announce every one, and `reminders.test.ts` every reminder, and look for all of those in each.
- **Only `Transfer became a Misdelivery` and `Copies to delete` give away that it's a Misdelivery**. The first is for **Administrators**, and the second says so only by asking for copies to be deleted. `Transfer recalled` never says so.
- **A Transfer's are announced where its status moves**, in `transfer-status.server.ts`, so that whatever moves it announces it: a page, the scanner or the hourly job. **A File request's are announced by who changes it**, in `file-requests.server.ts`, as the seed uses `file-request-status.server.ts` and must tell nobody.
- **What nobody is told of goes out as `Transfer updated` or `File request updated`**, with an id alone: sent, first **Collected**, **Expired**, recalled or given a team before anyone could see it, erased once it had ended, **Completed**, a title erased, and copies confirmed deleted or settled. A Transfer that answers a File request adds that one's `File request updated` to its own Event.
- **`Transfer erased`** is written by `files_erasure`, which can't read the Transfer, so what it says is read beforehand as `files_app`.
- **A person's email is the one they have now**, from `people`, or the one kept with the record for someone who has never been back.

**Open pages** hear all but the reminders as Nudges, `{ kind: "transfer" | "file-request", id }`, and read themselves again, so each shows only what its User may see ([ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)). A Transfer's or File request's page listens for its own id. To do, Everything, a Counterparty's page and `/your-files` listen for any. `/misdeliveries` listens for any Transfer. Everything repeats its search too. An open dialog keeps what was typed. `/downloads`, and the forms that send and ask, don't listen.

## People

`people` holds a row for each person who has used Files, by their Auth0 id, with their name and email now, and every email Files knows they've had (`known_emails`), so Files can reach someone whose record of a **Download**, say, holds an old email, and an Administrator can find them under one.

- **As they use Files**: once the App gate lets a request in, its User's row is added, or updated if their name or email differs. Nobody the gate refuses is kept. Nor does a [Tool](#tools)'s call keep anyone: an **External agent**'s credential has the person's email but not their name.
- **On Settings' `Email changed`**: the row moves to the new email, and both emails' cached lists are cleared. It applies by when the change was confirmed, so a repeat or an older one changes nothing but the emails they've had, and it adds nobody who hasn't used Files.
- **A Session from before an Email change**, on another device, still carries the old email, so using Files with the email a person was last moved from doesn't put it back.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with `files` as its slug: its own SST app, `poc-files`. Its dev port is 5186. Two clients are made by hand:

- **Its Auth0 deploy client**, `poc-files-deploy`, on each Auth0 tenant ([The deploy client](../../docs/external-apps.md#the-deploy-client)). Its secrets are `Auth0Domain`, `Auth0ClientId` and `Auth0ClientSecret`.
- **Its FGA client**, `files`, on `qa`'s and production's stores, with only the “Read and query” permission ([FGA](../../docs/external-apps.md#fga)). Its secrets are `FgaFilesClientId` and `FgaFilesClientSecret`. Personal stages need none.

The AWS resources a deploy creates are Files' server (the `Files` site's Lambda and its assets, in the platform's private subnets), its database (`FilesSecurityGroup`, `FilesCluster`, its database `filesdb`, `FilesMigrator` and its invocation, `FilesMigration`: [On deployed stages](../../docs/external-apps.md#on-deployed-stages)), its subscriber (`FilesSubscriber`, its queues `FilesEvents` and `FilesFailedEvents`, its rule on the platform's Bus and `FilesEventSourceMapping`), its outbox's sweep, `FilesOutboxSweep`, its hourly job, `FilesHourlyJob`, its storage ([On a deployed stage](#on-a-deployed-stage): `FilesBucket`, `FilesKey`, GuardDuty's plan `FilesMalwareProtection` and its role `FilesScannerRole`, and on production `FilesTrail` and its log bucket), its scan results (`FilesScanResultsSubscriber`, its queues `FilesScanResults` and `FilesFailedScanResults`, its rule on the account's default bus and `FilesScanResultsEventSourceMapping`), their IAM roles and, on `qa`, its certificate, DNS record and CloudFront distribution. In Auth0 it creates Files' client, its credentials and its enablement on the database connection. The two subscribers, the sweep and the hourly job make its row in the platform's `infra/writers.ts`.

The server, the scan results' Lambda, the hourly job, the migrator and the sweep link the platform's Bus (`platformBus()`, `events:PutEvents` only), as each publishes what's in the outbox. `FilesSubscriber` doesn't, as nothing it hears is announced on. The server has the `Realtime`, `Nudges` and `NudgesSecret` links too, from `platformLinks({ nudges: true })`, which grant nothing.

## Running it

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) run as for every External App (`npm run dev:isolated`, at `http://files.poc.localhost:5186`). After Docker restarts, run `npm run storage:up` as well as `npm run db:up`. Sign in as one of the `dev` store's Administrators. To send, be a member of an Operations team too: add yourself on its page in Entities. To see a Counterparty's page, sign in as a seeded Worker, Account Owner or Payroll manager (`paulagrant@recipher.co.uk`): `scripts/let-outsiders-in.ts`, which Isolation runs first, shows Files to them in the `dev` store.

## Per stage

Every step is by hand: nothing deploys for you.

1. Make both clients above, and set their five secrets for the stage.
2. Deploy the platform, from a commit with Files' Admission and the S3 endpoint in `infra/vpc.ts`, then Files.
3. Once every one of Files' Lambdas is up, so it's listening, run Account's, Worker's and Entities' `npm run announce` on the stage ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)), which fill its Copies. Run one again whenever a Copy of its App's records is stale.
4. On `qa`, [check its storage](#checking-a-deployed-stages-storage), before anyone but an Administrator sees Files.

Its first release on `qa` has [a checklist](../../docs/development/files-qa-release.md), with Entities' deploy, opening Files and the checks in a browser.

**Removing a stage** goes the other way: remove Files' stage before the platform's, since its cluster sits in the platform's subnets.

## The database

Files' database is laid out as [every External App's](../../docs/external-apps.md#the-database), with the tables `db/types.ts` lists. Files connects as `files_app`, which reads, inserts and updates, deletes only from the outbox, and only adds to its History and its evidence of a breach, such as its Downloads (`db/roles.test.ts`). Its hourly job connects as `files_retention`, which deletes what has had its time ([When things end](#when-things-end)), and its server as `files_erasure` too, only to [Erase](#erasing). To rotate either role's password, bump `rotation` in the keepers of `FilesRetentionDatabasePassword` or `FilesErasureDatabasePassword` (`infra/database.ts`) and deploy.

**Its seed** fills the Copies on a local database, and so for the tests, Isolation and e2e (`localSeed`). With them go a File request in every status, and a Transfer in every status sent each way for each kind of Counterparty, and one that needs a team (`seedTransfers`). The tests have no Transfers but their own (`testSeed`). The Copies are the Accounts, Legal Entities, Pay groups, Payroll providers and Operations teams the platform seeds, and seven of its Workers, so every kind of **Counterparty** is there:

- **Workers** in their Account's own Legal Entity, **EOR workers** in an Internal one, and Workers in none, with and without an Account.
- **Accounts** with a Legal Entity, and Cobalt Facilities, with none.
- **Payroll providers**, Internal and External, in the UK and outside it, named by a Legal Entity, by a Pay group alone or by neither. Those outside the UK have an Overseas basis in force, which each run of the seed renews for 180 days, except Recipher Payroll NL, which has none and so is refused. The bases are Files' own: Entities seeds none, so once its Events reach Files, record one there to send to such a provider.

They go in at `version` 0, so any Event replaces one. The Workers' Pay groups are Files' own, as Worker seeds none. No Operations team or Payroll provider has members, as Entities seeds none. On a deployed stage the seed writes nothing: the announces above fill the Copies.

## Maintenance

Files honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): its server shows the maintenance page, `FilesOutboxSweep` and `FilesHourlyJob` skip their runs, and `FilesSubscriber` and `FilesScanResultsSubscriber` are paused, their messages waiting on `FilesEvents` and `FilesScanResults`. So a Transfer stays Checking meanwhile, and one sent over 30 minutes before Files reopens may be Refused.

## Checks

Run [every External App's checks](../../docs/external-apps.md#checks) from `external/files/`. A data or receiver test fills Files through `receive` with the hand-made Events of `app/test/events.ts`. One that sends uses `app/test/data.ts`, over the test file's own database and bucket. A file it sends has to be what its name says: `app/test/made-up.ts` makes them up, and `app/test/files/` holds real ones.

### e2e

Files' suite runs as [every External App's](../../docs/external-apps.md#e2e) does, one run per machine: `npm run e2e` (`e2e/run.ts`) takes the lock the platform's `npm run e2e` takes, and stops at once, saying whose run holds it, while another run does. Arguments after `--` go to Playwright.

- **Its servers**: the stub at `https://localhost:5389`, and Files at `http://files.poc.localhost:5388`.
- **Its database** is `files_e2e`, seeded with `localSeed`, and **its bucket and FGA store** are both `files-e2e`.
- **Its Users**: `alice`, an Administrator in no Operations team, signs in by default, `olivia` is a member of the UK and Netherlands Payroll Teams and sends to `oliver`, Oliver Bennett, a seeded Worker, `paula` is a Payroll manager of Acme Construction, `pat` is a member of Liffey Payroll Bureau, and `will`, in nobody's records, is refused. `e2e/fga.ts` lets oliver, paula and pat in.
- **Its Bus and Nudges** (`e2e/nudges.ts`, as Track's): the `Bus` link points EventBridge at the stub, which publishes each Event as a Nudge on a local broker, and lists those it accepted at `GET /__test/events`.
- **Its specs**, in `e2e/tests/`: `sign-in.spec.ts`, where alice signs in and out, and will sees Not permitted, `send.spec.ts`, where olivia sends a Transfer, alice sees that it exists but not its message, and olivia hears which files have a password before uploading them, `checking.spec.ts`, where the stand-in scanner makes one Available and has others Refused, `download.spec.ts`, where olivia downloads a file, storage refuses one, and one is asked for once her Session has ended, `person-downloads.spec.ts`, where alice looks up what olivia downloaded, and olivia can't, `file-request.spec.ts`, where oliver answers what olivia asks for, and she completes it, `everything.spec.ts`, where olivia finds what oliver sent in To do and Everything, and sends to him from his page, `counterparty.spec.ts`, where paula downloads what olivia sent, and oliver sends us files, one lot of them Refused, which paula never sees, `recall.spec.ts`, where olivia recalls one while it's Checking and one that paula has seen, and oliver recalls what he sent us, `misdelivery.spec.ts`, where paula says that what olivia sent isn't for them, olivia agrees, paula says she deleted her copy, and alice downloads the timeline, `nudges.spec.ts`, where a Transfer arrives, is Collected and is Recalled on both sides' open pages, with no reload, `erase.spec.ts`, where alice erases what olivia sent and paula had seen, and `overseas-basis.spec.ts`, where pat downloads what olivia sent abroad, and olivia is refused a Payroll provider with no Overseas basis. Those that send, but for `send.spec.ts`, never send to a Worker (`e2e/send.ts`), so that olivia has never sent Oliver Bennett anything in `send.spec.ts`.
