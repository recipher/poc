# Every Download is recorded apart from History, or refused, and CloudTrail watches the bucket on production

Status: Proposed

If a file goes to the wrong person, or someone's account is misused, the first question is who downloaded what. **History** can't answer it, because a download changes no record ([0018](./0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)), and nor can S3, which sees only the role that signed the link ([0112](./0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)). So **Files keeps an insert-only record of each Download, gives nobody a link until it's saved, and on production has CloudTrail record every read of the bucket.**

**Changes are only what alters a record.** For a **Transfer**: sent, **Available**, **Refused**, **Recalled**, **Expired**, **Erased**, reported, answered, marked a **Misdelivery** ([0115](./0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)), and given to another **Operations team**. For a **File request**: made, edited, **Completed**, **Cancelled**, and its title erased. Answering a File request changes nothing on it, and **Collected** is worked out from the Downloads.

**A Download holds two parts, with different lives:**

- **Six years**, with its Transfer ([0113](./0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)): the file, the time, the side the **User** acted as, and their Auth0 id, with their name and email as they were. The id finds all of a person's Downloads after an **Email change**.
- **One year**: the network address and browser. That outlasts a **Payroll provider member**'s 6 months, so misuse found at a renewal can still be traced.

**No record, no download.** The Download is committed before the link is signed. If that fails, the person is asked to try again.

**Who sees them:**

|                                                                                | Downloads                                                                                       | History                                                                                  |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Operations team member, for their teams' Transfers; any Administrator, for all | Every one, with names on both sides                                                             | All of it                                                                                |
| **Counterparty**                                                               | Their own people's, with names; of ours, only that the team Collected each file, and when first | The dates of each status, never a change of team, or the reason for recalling or erasing |
| Network address and browser                                                    | Administrators only                                                                             |                                                                                          |

**Administrators can look up one person's Downloads** across every Transfer, on a page of its own, because a breach may have to be reported within 72 hours.

**CloudTrail covers what Files can't see**: someone with AWS credentials reading the bucket directly. It also shows whether a link was used. Its logs go to a bucket of their own, kept for one year under S3 Object Lock in compliance mode, so whoever it catches can't delete them.

## Considered Options

- **Downloads as Changes in History**: one list to read, but a Change says what a record was before and after, and here both are the same.
- **Recording each time a Transfer is opened**: its page shows a title, message and file names, but nothing inside a file. **Trails** keep **Page views** for 90 days, though one can be lost.
- **Keeping refused attempts**: most are old links or people who have changed role, and a lasting record would make suspects of them. The App's server logs have them, with the User and file ids.
- **Letting a download through when it can't be recorded**: the access check needs the same database, so it would rarely help, and the lost record couldn't be recovered.
- **Network addresses for six years**: hard to justify for something needed only to investigate misuse.
- **Object Lock in governance mode**: we could empty the log bucket early, but so could anyone holding the right permission.

## Consequences

- A Download proves that we handed over a link, not that the file arrived or was read.
- Files has no previews ([0112](./0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)). If it's ever given them, each preview is a Download.
- The hourly job that expires Transfers also clears network addresses and browsers after a year, with its own role, as the App's own role can't change a Download.
- The trail and its log bucket are two more AWS resources, on production only. **Nobody can empty that bucket early**, us included. The logs hold network addresses and random file keys, but no names or file contents.
- Object Lock is on the logs only. The files' own bucket still has none, so erasing a file still works.
- Matching a CloudTrail read to a Download is done by hand, from the file's key and the time.
- Looking up a person's Downloads is itself recorded only as a Page view in the Administrator's Trail.
- Nothing raises an alert on unusual downloading in v1.
