# Files

The files our operations staff exchange with **Payroll providers**, **Accounts** and **Workers**, as the Files **App** keeps them.

Uses **App** from [Platform](platform.md), **User**, **Administrator**, **Payroll manager**, **Operations team member** and **Payroll provider member** from [Identity](identity.md), **Worker**, **EOR worker**, **Account**, **Owner**, **Archived**, **Change** and **History** from [Records](records.md), **Notification** from [Notifications](notifications.md), and **Legal Entity**, **Internal Legal Entity**, **Pay group**, **Payroll provider**, **Overseas basis** and **Operations team** from [Entities](entities.md).

## Language

**Transfer**:
One sending of one or more files, in one direction, between an **Operations team** and one **Counterparty**, with a title and an optional message. It is about one **Legal Entity**, and stays with it if a **Worker** later moves to another's **Pay group**; one with no **Legal Entity** to be about is given an **Operations team** instead, by whoever on our side sends it, or by an **Administrator** when the **Counterparty** does; an **Administrator** may later move it to another. The **Operations team** that operates its **Legal Entity** now is the one that sees it, whichever did when it was sent. Once sent it is fixed: a mistake is put right by recalling it and sending another. Its record is kept after its files are gone, for six years from when it was sent, and then deleted, **History** included.
_Avoid_: Exchange, share, package, delivery, message, upload

**Counterparty**:
The one **Payroll provider**, **Account** or **Worker** on the other side of a **Transfer** or **File request** from our **Operations team**. Sending the same files to three makes three **Transfers**. It is always the whole of one, never a named person: an **Account**'s **Owner** and **Payroll managers**, all of a **Payroll provider**'s **Payroll provider members**, or the **Worker** alone. Whoever is one of them now sees everything it still has, and nobody else does, so an **Account** never sees what is exchanged with its **Workers**.
_Avoid_: Party (whose **Country** decides a **Milestone**'s **Working days**), partner, customer, recipient (either side may be), external user

**Connected**:
What a **Counterparty** is to each **Legal Entity** a new **Transfer** or **File request** with it may be about. A **Worker** is connected to the one whose **Pay group** they are in; a **Payroll provider** to each that names it or has a **Pay group** it runs; an **Account** to its own, and to each **Internal Legal Entity** that pays one of its **EOR workers**. A **Worker** or **Account** connected to none has an **Operations team** chosen instead; a **Payroll provider** connected to none can't be sent to or asked. One outside the UK can't be sent to without an **Overseas basis** in force either, though it can be asked, and can send. Once either is **Archived**, nothing new passes between them but the answer to an Open **File request**, and what they already have stays.
_Avoid_: Linked, related, assigned

**File request**:
What an **Operations team** asks one **Counterparty** to send: the **File kinds** wanted, a title and, where it has one, a due date. Any number of **Transfers** may answer it, and a **Counterparty** may also send a **Transfer** nobody asked for, but never makes a File request. Any **Operations team member** of that team may change one while it is Open, each time as a **Change**.
_Avoid_: Request (alone: in Time that is **Leave** not yet decided), ask, document request, task

**File request status**:
Where a **File request** stands: **Open**, until an **Operations team member** makes it **Completed** or **Cancelled**, both of which are final. A **Transfer** that answers it never completes it. One still Open after its due date is overdue, which is not a status. A Completed or Cancelled one is deleted after six years, **History** included.
_Avoid_: Request state, fulfilled, closed

**File kind**:
What a file is, from a fixed list: payroll input, payroll result, payslip, contract, identity document, bank details or other. The sender picks it for each file, unless the **File request** it answers already has. It decides how long the file is kept: 30 days for an identity document, bank details or other, and 90 days for the rest.
_Avoid_: File type (its format, such as PDF), category, tag, document type

**Transfer status**:
Where a **Transfer** stands: **Checking**, **Available**, **Refused**, **Recalled**, **Expired** or **Erased**. The last four are final, except that any of them may still become Erased. Being **Collected**, **Reported** or a **Misdelivery** is not a status.
_Avoid_: Transfer state, delivery status

**Checking**:
The **Transfer status** of one just sent, while each of its files is scanned for malware and checked to be what it claims. Its receiving side can't see it yet, and nobody can download it, its sender included. It lasts minutes, and never less than two, so that a mistake can be recalled before anyone sees it. One that gets no answer becomes **Refused**.
_Avoid_: Pending, processing, scanning, quarantined

**Available**:
The **Transfer status** of one whose files are all clean, so that either side can download them, as often as they like, until it is **Recalled**, **Expired** or **Erased**. While it is **Reported**, its receiving side can't, and nor can a **Payroll provider** outside the UK while it has no **Overseas basis** in force.
_Avoid_: Sent, delivered, live, active

**Refused**:
The **Transfer status** of one with any file that was infected, couldn't be scanned, has a password, or isn't what it claims to be. None of its files ever reach the receiving side: all are deleted at once, the clean ones too, and its record is kept. Its sender is told which file it was and why. An **Operations team** also sees that one sent to it was Refused; a **Counterparty** never sees one of ours that was.
_Avoid_: Rejected, blocked, failed, infected

**Recalled**:
The **Transfer status** of one its sending side has taken back, while **Checking** or **Available**, so that nobody can download it any more and its files are deleted at once. Anyone on that side may do it, not only whoever sent it, and so may an **Administrator** when that side is ours. They give a reason, which the receiving side never sees: wrong recipient, wrong file or no longer needed. The receiving side no longer sees its title, message or file names, and never learns of one recalled while Checking. A copy already downloaded can't be taken back.
_Avoid_: Withdrawn, revoked, cancelled, unsent

**Expired**:
The **Transfer status** of one whose time has run out, so that nobody can download it and its files and message are deleted within a day. Its time is set when it is sent, by whichever of its **File kinds** is kept the shortest, and nobody can extend it. It runs out whether or not the Transfer was **Collected**.
_Avoid_: Deleted, archived, lapsed

**Erased**:
The **Transfer status** of one an **Administrator** has removed for good, whichever side sent it and whatever its status was, because it should never have been sent or someone has the right to have it gone. Its files, message, title and file names are deleted at once, and what is left shows who exchanged and downloaded what kinds of file, and when. Both sides see that it was Erased, unless they had never been told of it, but only our staff see the reason. An Administrator may also erase the title of a **Completed** or **Cancelled** **File request**, whose status doesn't change.
_Avoid_: Deleted, purged, removed, redacted, **Recalled** (which its sending side does)

**Download**:
One **User** starting to download one file of a **Transfer**, once, as kept by Files: who, as which side, and when. Doing it again makes another, and the sending side's count too. It shows that the file was handed over, not that it arrived or was read. It alters nothing, so it is not a **Change**, and a file whose Download can't be recorded isn't handed over. An **Operations team member** sees every one of their teams' **Transfers**, an **Administrator** every one, and a **Counterparty** sees only its own people's. It is deleted with its Transfer's record.
_Avoid_: Access log, view, open, receipt

**Collected**:
A **Transfer** with at least one **Download** by its receiving side. Each file also shows whether it has been, and when first. The sending side downloading its own files doesn't count.
_Avoid_: Downloaded (say it of a file), opened, read, received

**Reported**:
A **Transfer** that is **Available** or **Expired** and that someone on its receiving side has said isn't for them. That side can't download it until the sending side, or an **Administrator** when that side is ours, says it was right. If they agree instead, it is a **Misdelivery**.
_Avoid_: Disputed, rejected, flagged, returned

**Misdelivery**:
A **Transfer** that became **Available** and that its sending side, or an **Administrator** when that side is ours, says went to the wrong **Counterparty** or held the wrong file, whether or not it was **Collected**. They say so when recalling it, or later, when its **Transfer status** doesn't change. Its receiving side no longer sees its title, message or file names, and each person still there who made a **Download** of it is asked to confirm that they have deleted their copies, or to say why they can't. An **Administrator** may settle someone's copies outside Files instead, with a note. **Administrators** see every one, as each may be a personal data breach.
_Avoid_: Breach (which is for whoever assesses it to decide), incident, misdirected file, wrong send
