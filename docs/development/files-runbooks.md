# Files' runbooks

For an **Administrator**. Each starts with what to do first. Button and page names are in **bold**. Terms are the [Files glossary](../glossary/files.md)'s.

- [A file went to the wrong place](#a-file-went-to-the-wrong-place) (a **Misdelivery**): recall it now, then read on
- [Someone asks us to erase their files](#someone-asks-us-to-erase-their-files)
- [Recording an Overseas basis](#recording-an-overseas-basis)
- [Someone leaves](#someone-leaves)

**This isn't legal advice.** Where it says **Ask**, the answer is for whoever handles data protection for the company, today Johnny ([#1328](https://github.com/recipher/poc/issues/1328)). What they still have to settle is [at the end](#not-settled-yet). Until then Files holds made-up files only ([#1330](https://github.com/recipher/poc/issues/1330)).

## A file went to the wrong place

**Recall it before anything else. Don't Erase it**: that also removes the title and file names, which a report may need ([ADR 0115](../adr/0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)).

### 1. Stop it

Open the **Transfer**, from **Possible mistakes** in Files' **To do**, or by searching **Everything**. If we sent it, you can do this without being in its **Operations team**. Do what its page offers:

| The page shows                              | Do this                                                                                                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Recall**                                  | Choose **Wrong recipient** or **Wrong file**, then **Recall transfer**. Never **No longer needed**, which doesn't make it a Misdelivery                                                                                               |
| "… says this isn't for them" and **Answer** | Choose **No, it went to the wrong recipient** or **No, it has the wrong file**, then **Recall transfer**, or **Mark as a misdelivery** if it has ended                                                                                |
| **It was a mistake**                        | It has already ended. Choose the reason, then **Mark as a misdelivery**                                                                                                                                                               |
| None of these, and they sent it to us       | Only they can recall it. Have a member of the team press **This isn't for us**, then **Report it**. Tell the sender by phone or email too. If they never answer, note its title and file names in the case, then [Erase](#3-erase) it |

- Recalled while **Checking**, it never reached them and isn't a Misdelivery. Stop here.
- **They sent it to us by mistake**: anyone on our side who downloaded it deletes their copies, then presses **I've deleted my copies and not passed them on** on its page. Whether we have anything to report is for step 5.
- A recall deletes the files and message at once, and hides the title and file names from them. It can't take back a copy already downloaded.

### 2. Write down when we knew

Note the time that someone first noticed or told us, and who. Count **72 hours** from then, nights and weekends included. The law counts from when the controller became "aware", which may be later, but **Ask** before relying on that.

Tell whoever handles data protection now. Don't wait for the rest of this list.

### 3. Get the evidence

1. In Files, open **Misdeliveries**, then **Details** on its row. Only Administrators see this Section.
2. Press **Download timeline**. It has what was sent, when, everyone who downloaded it, everyone who could have opened it, and what people have said since.
3. Keep it with the breach record, never in Files or an email. It holds names and the title, and neither an Erase nor Files' six years reaches it. **Ask** where that is and when to delete it.

"**Never downloaded**" isn't the all-clear: they could have read the title and file names. A **Download** shows that we handed the file over, not that it was read.

### 4. Get the copies deleted

Files asks each person who downloaded it, and still has access, to confirm. **Who downloaded it** shows where each stands:

| It says                   | Do this                                                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Says deleted**          | Nothing. It's what they told us, not proof                                                                                             |
| **Hasn't answered**       | Contact them. Files reminds them once, after 2 days                                                                                    |
| **Can't confirm**         | Read their note, which only Administrators see. If a copy was passed on, tell whoever is assessing it: that's more people              |
| **Contact outside Files** | They've lost access, so can't answer in Files. Write to the email shown. Someone Blocked may not show this way, so check anyone silent |

Once you've dealt with someone's copies yourself, press **Mark settled** and say what was agreed. It can't be undone or edited.

### 5. Assess it

Whoever handles data protection decides this, not Files, and not you alone. Give them the timeline and:

- whose data it is, how many people, and what kind of file. **Bank details**, an **Identity document** or a payroll file covers more than one line on a payslip
- who got it, whether we have a contract with them, and whether they're a stranger to the person
- who downloaded it, and what they've said of their copies
- **whose breach it is**: ours to report if we decide why and how that data is used (its _controller_). If we only handle it for an **Account** (its _processor_), we tell the Account and it decides. We assume controller for our own staff and **EOR workers**, and processor for an Account's own employees. **Ask**, as this isn't confirmed

The ICO has a [self-assessment](https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach-assessment/) that says whether to report.

### 6. Tell who has to be told

| Who                       | When                                                                                                                                                                                                                                                                                                                 | How                                                                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The Account**           | If we're its processor: [without undue delay, whatever the risk](https://www.legislation.gov.uk/eur/2016/679/article/33). Its contract may set a time                                                                                                                                                                | Its contact for breaches. **Ask** who that is                                                                                                                                                                  |
| **The UK's ICO**          | If we're controller: [within 72 hours where feasible, unless a risk to people is unlikely](https://www.legislation.gov.uk/eur/2016/679/article/33). Later needs a reason                                                                                                                                             | [Its online form](https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach/), about 30 minutes, which can't be saved half-way. Send what you know: the rest may follow                        |
| **An EU regulator**       | If people in the EEA are affected, [EU GDPR applies as well](https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach/personal-data-breaches-a-guide/). In Ireland that's the DPC, also [within 72 hours](https://www.dataprotection.ie/en/organisations/know-your-obligations/breach-notification) | For the DPC, its [Breach Notification Form](https://www.dataprotection.ie/en/organisations/know-your-obligations/breach-notification), marked cross-border if it is. **Ask** which regulator, and whether both |
| **The people whose data** | If a high risk to them is likely: [without undue delay](https://www.legislation.gov.uk/eur/2016/679/article/34), in plain words                                                                                                                                                                                      | From the controller. Say what happened, what may follow, what we've done and whom to contact                                                                                                                   |

A report to the ICO [says at least](https://www.legislation.gov.uk/eur/2016/679/article/33): what happened, roughly how many people and records, a contact, what may follow, and what we've done.

### 7. Write it up, reported or not

[Every breach is recorded](https://www.legislation.gov.uk/eur/2016/679/article/33): the facts, its effects, what we did, and why it was or wasn't reported and who decided. **Files isn't that record.** The DPC [asks for the same](https://www.dataprotection.ie/en/organisations/know-your-obligations/breach-notification) when there was no risk.

### 8. Finish

1. Download the timeline again once everyone has confirmed or been settled: the row then says **All settled**. Until then it stays in **To do**.
2. Send the right file to the right place, as a new Transfer.
3. Only now, and only if it must go, [Erase](#3-erase) it. After that a timeline has no title, file names or earlier notes.

## Someone asks us to erase their files

A **Worker** may ask any of us, [aloud or in writing](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/). **Note the date you got it**: the answer is due [without undue delay, and within one month](https://www.legislation.gov.uk/ukpga/2025/18/section/76), or up to two more for a complex request, if we tell them so, and why, in the first month.

### 1. Pass it to whoever decides

- **The Account's own employee**: probably the Account. Send it on today.
- **An EOR worker, or our own staff**: probably us.

**Ask**, as this rests on who is controller. They decide file by file: the right [doesn't cover what the law requires be kept, or what a legal claim needs](https://www.legislation.gov.uk/eur/2016/679/article/17). Don't Erase anything until they've said what goes. If all or part is refused, whoever decides tells the person [why, and how to complain](https://www.legislation.gov.uk/eur/2016/679/article/12).

### 2. Find the files

1. In Files, open **Everything** and filter **Who** by the Worker. That lists every Transfer and **File request** with them, finished ones too.
2. Ask the **Operations team** about files that name them inside someone else's Transfer, such as a payroll input. Files can't search for those.
3. From each Transfer's page, copy who is under **Downloads** into the case. They may hold copies, and [whoever we gave the data to must be told](https://www.legislation.gov.uk/eur/2016/679/article/19), unless that's impossible or takes disproportionate effort. **Ask** who tells them.

**Went to the wrong place too?** Do [that runbook](#a-file-went-to-the-wrong-place) first.

### 3. Erase

**It can't be undone.** Only an Administrator can.

1. On each Transfer agreed, press **Erase**, give a reason, then **Erase for good**. Put the case's reference in the reason and **name nobody**: it's kept for six years and can't be edited.
2. On each File request agreed, press **Erase title**, give a reason, then **Erase for good**. It shows only once the request is **Completed** or **Cancelled**: a member of its team presses **Complete** or **Cancel request** first.

Do both: a File request and the Transfer that answers it often share a title, and neither takes the other's.

### 4. Tell them

Say what went and, just as plainly, what didn't:

| Gone at once                                                              | Still here                                                                                                                                                         |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The files, message, title, file names and notes, from its **History** too | For six years from when it was sent: that a Transfer with them took place, who sent, downloaded and could open it, the **File kinds**, sizes, dates and our reason |
|                                                                           | For 35 more days: production's database backups, which hold the title, file names and message, not the files                                                       |
|                                                                           | Copies someone already downloaded, which we can't reach                                                                                                            |
|                                                                           | Their record as a Worker, and anything in other **Apps**. Erasing those is a question for the whole platform, not yet answered                                     |

If the files' storage fails, the files follow within the hour. If production's database is ever restored from a backup, do every Erase since that backup again: keep a list of them with the cases.

## Recording an Overseas basis

**You record what whoever handles data protection decided. You don't decide it.** Without one in force, Files refuses to send to a **Payroll provider** outside the UK, and its members can't download what we sent ([ADR 0118](../adr/0118-files-go-to-a-payroll-provider-outside-the-uk-only-while-its-overseas-basis-is-in-force.md)). They can still send to us, and we can still ask them for files.

### 1. Have both laws checked

One Overseas basis stands for UK **and** EU law, and the two differ. **Ask** whoever handles data protection to answer both, in writing, for this provider and its **Country**:

| The provider is          | UK law                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | EU law, if it reaches the data                                                                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In the EEA               | [Adequacy regulations cover every EEA country](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/adequacy-regulations/is-the-restricted-transfer-covered-by-adequacy-regulations/)                                                                                                                                                                                                                                                                                                                                              | Its rules on transfers abroad are for [countries outside the EEA](https://www.dataprotection.ie/en/organisations/international-transfers/transfers-personal-data-third-countries-or-international-organisations)                    |
| Elsewhere, with adequacy | [The UK's list](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/adequacy-regulations/is-the-restricted-transfer-covered-by-adequacy-regulations/). Canada, Japan and the US are covered only in part: check that the provider is in that part                                                                                                                                                                                                                                                                                 | [The EU's own list](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en), which is separate. On one isn't on both                                              |
| Elsewhere, without it    | A signed [IDTA, or the EU's standard clauses with the UK Addendum](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/appropriate-safeguards/what-are-standard-data-protection-clauses-the-uk-idta-and-the-addendum/), **and** a [transfer risk assessment](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/a-guide-to-international-transfers/how-do-we-comply-with-the-transfer-rules-if-were-initiating-the-restricted-transfer/), done first. The EU's clauses alone don't count | Usually the [EU's standard clauses](https://www.dataprotection.ie/en/organisations/international-transfers/transfers-personal-data-third-countries-or-international-organisations). An IDTA is the UK's own: ask what covers EU law |

If either law applies and isn't covered, **record nothing** and go back to them.

### 2. Record it

1. In **Legal Entities**, open **Payroll Providers**, the provider, then its **Overseas basis** tab. One in the UK has no such tab, and needs none.
2. Fill it in:
   - **Legal ground**: **Adequacy regulations**, **UK international data transfer agreement**, **EU standard clauses with the UK Addendum** or **Other**.
   - **Reference**: where the agreement and risk assessment are kept. Needed for all but adequacy. The documents themselves aren't uploaded.
   - **Note**: the ground under each law, who decided and when, such as "UK: adequacy regulations. EU: not a transfer abroad. Decided by D. Example, 4 January 2027". The form insists on it only for **Other**: write it every time.
   - **Review date**: the last day it's in force, 12 months ahead at most. Make it sooner if the agreement ends sooner.
3. Press **Save**. The page then says "In force until the end of …", and sending and downloading work within seconds.

### 3. Keep it in force

- Administrators are reminded 30 and 7 days before the review date, in the **Inbox**. To get it by email too, turn on **Email** for **Legal Entities** in **Settings**, **Notifications**: it's off until you do. One recorded with less than 30 days to go is reminded the next day. After the review date, sending and downloading stop until someone records it again. Have step 1 done afresh: don't only move the date.
- **Changing the provider's Country removes it.** Record another for the new one.
- **The ground has gone** (an agreement ended, a list changed): press **Remove overseas basis**, then **Remove**. Downloads stop, but nothing is **Recalled**: recall what they shouldn't keep.
- **A UK provider whose people work abroad** isn't caught by Files. **Ask** what its contract must say.

## Someone leaves

**Remove them from what lets them open files first, then Block them.** Removing works at once. A Block waits for their next sign-in, up to an hour later, and removes them from nothing ([ADR 0109](../adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)).

### One of our staff

1. In **Access**, open the **User**. **Permissions** lists their **Operations teams**, as "Operations team 1", "Operations team 2". Open each, and on its **Members** tab press **Remove** beside their email, then **Remove**.
2. If they're an **Administrator**, turn **Administrator** off there too.
3. If they're a member of one of our own **Payroll providers**, remove them there as well: in **Legal Entities**, **Payroll Providers**, the provider, **Members**. Access doesn't list these.
4. Back in Access, press **Block**. If it says "They're still in …", go back to step 1.
5. **Has the team anyone left?** If not, add someone: nobody can open its files until you do.

### Someone at a Payroll provider

1. In **Legal Entities**, open **Payroll Providers**, the provider, then **Members**. Press **Remove** beside their email, then **Remove**. They lose its files and its view of **Legal Entities** at once. Check any other provider they work for.
2. In Access, **Block** them, unless they use the platform for something else.
3. **The whole company has gone?** Press **Archive** on the provider, which ends all its members' access at once. Restoring it brings back those whose membership hasn't ended.

Each membership ends after 6 months unless it's renewed. When renewing, ask the provider who has left, and press **Renew** on each who hasn't. **Renew all until …** renews the leavers too.

### Someone at an Account

In **Account**, open the Account:

- **A Payroll manager**: on **Account members**, turn **Payroll manager** off, or press **Remove** if they have no other role.
- **The Owner**: press **Edit**, put the new Owner's email in **Owner email**, and choose **New Owner**, never **Same person**, when it asks. The old one loses the Account's files at once.

### A Worker

A Worker sees their own files alone, and may need their last payslip. **Don't Block them yet.**

1. **Send the final payslips first**, before anyone Archives the Worker, or the **Legal Entity** that pays them. Nothing new can be sent once either is **Archived**.
2. Tell them to download what they need before it expires, 30 or 90 days after it was sent.
3. Then Archive them in **Worker**. They still have what was sent, until it expires.

**Closing a Legal Entity?** Send every Worker's final payslips before you Archive it.

### After anyone leaves

- **Worried about what they took?** In Files, open **Downloads**, enter their email and press **Look up**. It lists every file they were handed, with the network address and browser for a year.
- **They still have copies of a Misdelivery**: they show as **Contact outside Files**. [Get those settled](#4-get-the-copies-deleted).

## Not settled yet

For Johnny or a lawyer, mostly in [#1328](https://github.com/recipher/poc/issues/1328). Each needs an answer before the first real file.

- **Who** handles data protection, and who stands in at a weekend.
- **Where** the breach record, timelines and erasure cases are kept, and for how long.
- **When the 72 hours start**, if someone reports a file and it takes time to be sure.
- **Our role** for each kind of file (L2, L3), which decides who reports a breach and who answers an erasure request.
- **Which EU law and regulators** reach us (L4), and national law for each EU country (L6).
- **What contracts say** about breaches: how soon, and whom to tell (L10).
- **Whether six years** of names and Downloads may outlive an Erase (L1, L7).
- **Transfers abroad** (L8): whether one Overseas basis can stand for both laws, whether **Accounts** and Workers abroad need any, and what happens if the EU's adequacy decisions for the UK, [which last until 27 December 2031](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/receiving-personal-information-from-the-eea/), lapse.
