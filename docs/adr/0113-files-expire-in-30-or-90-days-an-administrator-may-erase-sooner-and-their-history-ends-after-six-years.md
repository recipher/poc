# Files expire in 30 or 90 days, an Administrator may erase them sooner, and their History ends after six years

Status: Proposed

UK and EU GDPR set no period for keeping a file, only that we choose one we can justify and keep to it. The statutory periods, of two to six years, bind the employer's own records, and **Files** isn't the system of record. So **a Transfer's files are kept only long enough to collect and check, and what's left is kept six years as proof of what was disclosed, then deleted, its History included.** That is the first scheduled end to a **History**, which every other **App** keeps for good ([0018](./0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)).

**The period comes from the File kind.** It is 30 days for an identity document, bank details or other, and 90 days for a payroll input, payroll result, payslip or contract. A **Transfer** has one status, so it goes whole, at the shortest period of any file in it. The periods are in the code and the same for every **Counterparty**. The expiry date is worked out when it's sent and stored, so a later change of period leaves it alone.

**The clock starts when it's sent and nothing moves it**: not being **Collected**, nor its Counterparty being **Archived**. Nobody can extend it. It ends with the 30th or 90th day in UK time, when Files stops signing links. An hourly job then deletes the files and the message. An S3 lifecycle rule deletes anything older than 95 days, in case the job fails.

**Refused, Recalled and Erased delete the files and message at once.**

**Only an Administrator may Erase**, whichever side sent the Transfer, and gives a reason only our staff see. It is for a file sent to us by mistake, or a **Worker**'s right to erasure, which expiry could answer too late. It also clears the title and file names, from History too, since they may name someone. It works on a Transfer already finished with, and clears the title of a closed **File request**. It clears each file's SHA-256 too, which would prove that a copy is that file. The Administrator still can't open the files.

**Six years**, the limit for a contract claim in England and Wales, runs from when a Transfer was sent, or a File request was **Completed** or **Cancelled**. Until then the record keeps both sides, the File kinds, sizes, dates, History and the record of downloads, except each one's network address and browser, which go after a year, each ending as an expiry date does, with the last day in UK time ([0114](./0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)).

## Considered Options

- **The statutory periods**: people could come back for a file years later, but Files would become a system of record, with periods for each **Country**.
- **One period for every kind**: simpler, but passports and bank details would wait as long as payroll.
- **Starting the clock when it's Collected**: a file nobody collects would never go.
- **Periods set by Administrators, or for each Account**: nobody has asked for it, and every setting would need its own justification.
- **A legal hold that stops expiry**: it needs a state, someone to order it and regular reviews. A member downloads what a dispute needs and keeps it with the case instead.
- **Operations team members may Erase**: quicker, but whoever mishandled a file could also remove the evidence.
- **Keeping the record for good**, as other Apps do: it names people, so it needs an end too.

## Consequences

- A lawyer should confirm the periods, the six years and the lack of a hold before launch. What the other side recalls before we download it can't be kept for a dispute.
- Whoever must keep a document by law has to save it elsewhere before it expires.
- The App's own role still can't change or delete History. Expiry and Erase each use a role of their own, as Service's retention does ([0037](./0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). Only Erase's can clear a title and file names from History, and it can't delete a record. Files' server uses it only to Erase.
- Aurora's backups on production keep what was deleted for 35 days more. The files have no backup ([0112](./0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)).
- Erasing can't reach a copy already downloaded. The record of downloads shows who else to tell.
- Files about a Worker inside somebody else's Transfer can't be searched for. The Operations team has to identify them.
- A Worker's name stays in the record until the six years are up. Erasing a Worker's own record is a question for the whole platform.
