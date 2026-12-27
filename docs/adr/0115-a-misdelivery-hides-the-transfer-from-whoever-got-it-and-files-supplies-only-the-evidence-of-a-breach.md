# A Misdelivery hides the Transfer from whoever got it, and Files supplies only the evidence of a breach

Status: Proposed

A file sent to the wrong person is a personal data breach. Every one must be documented, and one that must be reported has a 72-hour limit. A **Transfer** sent by mistake may also have been downloaded, and even its title and file names can disclose something. So **Files makes the wrong recipient hard to choose, lets either side raise a mistake, hides a Misdelivery from its receiving side, and gives Administrators the evidence. It doesn't assess or report the breach.**

**Before it's sent**, our staff:

- pick the **Legal Entity** first, then only a **Counterparty** connected to it: its **Account**, a **Payroll provider** that runs its payroll or a **Worker** it pays. One with no Legal Entity is found by a separate route. Nothing is preselected, except from a Counterparty's own page or a **File request**.
- review every Transfer before it goes: the recipient, who can open it, and each file with its **File kind**. A Counterparty doesn't, as it can only send to us.
- can't send a payroll input or payroll result to a Worker, as these usually cover many people.
- are warned when the name of a file for a Worker holds the full name of another Worker of that Legal Entity, and when our side has never sent the Counterparty anything.

**Every Transfer stays Checking for at least 2 minutes**, whichever side sent it and however fast its scan ([0112](./0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)), so that a mistake noticed at once can be recalled before anyone sees it.

**Recalling needs a reason**: wrong recipient, wrong file or no longer needed, with an optional note. Only the sending side and **Administrators** see them.

**After any recall the receiving side loses the title, file names and message.** It sees only that a Transfer was **Recalled**, when, its File kinds and its own **Downloads**. It never learns of one recalled while Checking.

**The receiving side can say "This isn't for us"** of a Transfer that is **Available** or **Expired**. That stops its downloads and tells the sending side and Administrators at once, as it may start the 72 hours. Whoever may recall the Transfer ([0111](./0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)) then agrees, or says it was right, which opens it again. Its expiry date doesn't move. If a Counterparty never answers our report, an Administrator can **Erase** the Transfer.

**A Transfer is a Misdelivery once the sending side says so**, by its reason for recalling it or by marking one that has already finished. It counts even if nobody downloaded it, but not if it never became Available. It is not a **Transfer status**. Each person on the receiving side who downloaded a file is asked to confirm that they've deleted their copies and not passed them on.

**Someone who can't confirm says so instead**, with a note of what happened, such as having forwarded a file. Only Administrators read the note: the sending side sees that they can't confirm. They may still confirm later.

**An Administrator may mark one person's copies as settled outside Files**, with a required note, once they've dealt with them another way: that person has left, can't confirm or never answered. Until every person has confirmed or been settled, the Misdelivery stays on the to-do lists of the sending side, when that is ours, and of Administrators.

**Administrators get** a list of every Misdelivery, and a timeline of each to download: when it was sent, became Available, was reported and was recalled, every Download, the confirmations, who couldn't confirm, what was settled outside Files, and who could have opened it. Access follows who someone is now, so Files keeps the names of those who could open a Transfer when it becomes Available, and again when it is reported, recalled or marked. They are deleted with its record ([0113](./0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)).

## Considered Options

- **A second person's approval**: it holds up routine payroll work, and approvers tend to wave things through.
- **Typing the recipient's name to confirm**: tedious enough on every send to become a habit, and the button already names them.
- **Leaving the title and file names after a recall**: simpler, but "Payslip, Maria Garcia" would stay on the wrong person's screen.
- **A Misdelivery only once Collected**: fewer to assess, but the title and file names could already have been read. The timeline shows whether it was Collected.
- **A breach log in Files**, with the assessment and a 72-hour clock: who must report depends on whether we are controller or processor for that file, and it would compete with the real log.

## Consequences

- A confirmation is what someone said, not proof. Someone who has since lost access can't give one in Files, and is asked outside it. An Administrator's note that it was settled is no more than that either.
- Someone who joined and left between two lists of who could open a Transfer is missing from both, but any Download they made is still kept.
- The warning about names reads only file names, so it misses a file with a vague one.
- When our team is the receiving side, what is hidden is hidden from its members in **History** too, and only Administrators still see it.
- Hiding a title in Files couldn't take it out of a **Notification** already sent, so none carries one ([0116](./0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md)).
- A runbook covers the assessment, the 72 hours and who to tell. It says to recall first: Erasing also removes the title and file names, which the report may need.
