# What UK and EU GDPR expect of retention, erasure and access records

**Question.** What do UK and EU GDPR, and guidance from the ICO and EDPB, expect of a system through which our operations staff exchange payroll, identity and bank documents with Payroll providers, Accounts and Workers?

**Date.** 27 December 2026.

**Method.** I read the law on legislation.gov.uk and EUR-Lex, and guidance from the ICO, the EDPB, the Commission, HMRC and GOV.UK, as published on this date. UK articles are the revised text, which includes the Data (Use and Access) Act 2025. Terms such as Account and Payroll provider are those of the [glossaries](../../GLOSSARY-MAP.md).

**Caveat.** This is product research, not legal advice, and it reports trade-offs without choosing between them. Claims are labelled:

- **Law**: a statute, regulation or judgment requires it.
- **Guidance**: a regulator recommends it. It isn't binding, but it is what a regulator will measure us against.
- **Inferred**: my reading of how the sources apply to Files. No source says it directly.
- **Lawyer**: numbered [questions at the end](#questions-for-a-lawyer), as **L1** and so on.

## Summary

What bears most on the later decisions:

1. **No GDPR rule sets a number of days or years.** We must choose a period for each kind of file, justify it by purpose, write it down and enforce it. The statutory periods below (two to six years) bind the **employer's records**. They don't by themselves justify a long life for a second copy in Files (inferred, L1).
2. **"Files expire, and Files isn't the system of record" fits storage limitation, on one condition**: whoever has the statutory duty must have the document elsewhere before it expires. Two exceptions pull against a fixed expiry: a hold for a legal claim, and a Worker's right to have data restricted instead of erased.
3. **An erasure request is decided file by file, and usually by someone else.** The controller decides, and for an Account's own employees that is probably the Account, not us. Files needs to delete early, hold, record the reason and pass the request on.
4. **Neither GDPR sets the contents or life of an access log.** The best model is a UK logging rule for the police, which doesn't bind us. The log is itself personal data, so it needs its own period. Under EU case law, a Worker can ask when and why their data was viewed, but not usually which employee viewed it.
5. **MFA isn't named in the law, but its absence has been penalised.** The ICO found a processor in breach of Article 32 for leaving one customer-facing entry point without it, and didn't accept customers' reluctance as an excuse. Its guidance says to use it wherever possible, more so for sensitive data.
6. **We probably hold more than one role**: controller for our own staff and EOR workers, and processor for Accounts' employees, with External payroll providers as sub-processors. That decides who authorises providers, who answers requests and who reports breaches (L2, L3).
7. **Letting a provider outside the UK open a file is a transfer**, even though the file stays in `eu-west-2`. Storing EU data in the UK rests on an EU adequacy decision that expires on **27 December 2031**.
8. **A file sent to the wrong person is a personal data breach**, reportable within 72 hours unless risk is unlikely. Whether it was opened, and by whom, is what decides that, so the download record and the ability to withdraw a file matter most here.
9. **The UK changes are in force.** The 2025 Act's data protection provisions have all commenced. It leaves retention periods, security, processor contracts and the 72 hours as they were, but adds a complaints duty, changes request deadlines and rewords the transfer test. The EU's own reform, which would relax breach reporting, is still only a proposal.

## Which law applies, and what changed in 2025 and 2026

**Scope (law).** Each regime applies to processing in the context of an establishment in its territory, wherever the processing happens: [UK GDPR, Article 3](https://www.legislation.gov.uk/eur/2016/679/article/3) and [EU GDPR, Article 3](https://eur-lex.europa.eu/eli/reg/2016/679/oj). Both also reach organisations outside, where they offer goods or services to people inside or monitor them there. **Inferred**: an Internal Legal Entity registered in an EU country brings EU GDPR with it, as does an Account or Payroll provider established there. Many files will fall under both (L4).

**The UK's Data (Use and Access) Act 2025.** The ICO said on 19 June 2026 that [all its data protection provisions are in force](https://ico.org.uk/about-the-ico/what-we-do/legislation-we-cover/data-use-and-access-act-2025/the-data-use-and-access-act-2025-what-does-it-mean-for-organisations/). GOV.UK [lists the commencement regulations](https://www.gov.uk/guidance/data-use-and-access-act-2025-plans-for-commencement).

| Change that bears on Files (law)                                                                                                                                                                                                                | In force from                                                           | EU equivalent                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access requests need only a [reasonable and proportionate search](https://www.legislation.gov.uk/ukpga/2025/18/section/78)                                                                                                                      | Royal Assent, 19 June 2025, treated as in force from 1 January 2024     | No such text in [Article 15](https://eur-lex.europa.eu/eli/reg/2016/679/oj)                                                                                                                                                                     |
| The one-month deadline runs from the latest of the request, any identity proof asked for and any fee, and [pauses while the controller waits for a clarification](https://www.legislation.gov.uk/ukpga/2025/18/section/76) of an access request | [5 February 2026](https://www.legislation.gov.uk/uksi/2026/82/made)     | [Article 12(3)](https://eur-lex.europa.eu/eli/reg/2016/679/oj): one month from receipt, extendable by two                                                                                                                                       |
| Transfers must meet a "[not materially lower](https://www.legislation.gov.uk/eur/2016/679/article/46)" standard of protection                                                                                                                   | [5 February 2026](https://www.legislation.gov.uk/uksi/2026/82/made)     | "[Essentially equivalent](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/a-guide-to-international-transfers/how-do-we-comply-with-the-transfer-rules-if-were-initiating-the-restricted-transfer/)" |
| Controllers must [make complaining easy, acknowledge a complaint within 30 days](https://www.legislation.gov.uk/ukpga/2018/12/section/164A), and respond without undue delay                                                                    | [19 June 2026](https://www.legislation.gov.uk/uksi/2026/82/made)        | None equivalent found                                                                                                                                                                                                                           |
| The Information Commission replaces the Information Commissioner                                                                                                                                                                                | [30 September 2026](https://www.legislation.gov.uk/uksi/2026/1015/made) | Not applicable                                                                                                                                                                                                                                  |

This note still says "the ICO", as its website does. Many ICO pages cited here carry a banner saying they are under review because of the Act, so their wording may change.

**The EU's Digital Omnibus isn't law.** The Council [agreed a negotiating mandate on 21 October 2026, but Parliament isn't expected to vote on its own until spring 2027](https://data.consilium.europa.eu/doc/document/ST-16354-2026-INIT/en/pdf). The Council's text would [require notifying a regulator only of breaches likely to result in a high risk, within 96 hours](https://data.consilium.europa.eu/doc/document/ST-14532-2026-INIT/en/pdf). Until something is adopted, both regimes use 72 hours and the lower threshold.

## Who is controller and who is processor

**Law.** The roles follow the facts: the controller [decides the purposes and means](https://www.legislation.gov.uk/eur/2016/679/article/4), and a processor that decides them itself [is treated as a controller](https://www.legislation.gov.uk/eur/2016/679/article/28). The ICO adds that the question is asked [for each processing activity, not each organisation](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/controllers-and-processors/controllers-and-processors/how-do-you-determine-whether-you-are-a-controller-or-processor/), and that deciding how long to keep data points to being a controller.

**Guidance on payroll.** An employer that outsources payroll is [the controller, and the payroll company its processor](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/employment-practices-and-data-protection-keeping-employment-records/using-employment-records). The EDPB agrees [where the employer instructs whom to pay, how much, when and how long to store the data](https://www.edpb.europa.eu/system/files/2023-10/EDPB_guidelines_202007_controllerprocessor_final_en.pdf), while a bank making the payments is a controller in its own right. A standardised cloud store that only stores data on instructions is a processor (same guidelines).

How that might map to us. Every row is **inferred** and depends on the contracts (L2, L3):

| Files about                                                          | Likely controller                          | Likely us                                                          | Likely External payroll provider                                      |
| -------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Workers employed by an Account's own Legal Entity                    | That Legal Entity, as employer             | Processor                                                          | Our sub-processor if we engage it; the Account's processor if they do |
| EOR workers, employed by one of our Internal Legal Entities          | That Internal Legal Entity, as employer    | Controller                                                         | Processor                                                             |
| What an Account receives about its EOR workers                       | The Account, for its own purposes, and us  | Separate or joint controller, not settled                          | Not applicable                                                        |
| Unallocated Workers paid by an Internal Legal Entity                 | That Internal Legal Entity                 | Controller                                                         | Processor                                                             |
| Users' sign-in details and the access log, kept for our own security | Us, at least for our own security purposes | Controller, possibly also processor for each Account's audit needs | Not applicable                                                        |

If the Internal Legal Entities and the company that runs the platform are different companies, one may be processor for another, which also needs a contract (inferred, L2).

**What follows (law, [Article 28](https://www.legislation.gov.uk/eur/2016/679/article/28), the same in substance in the EU text):**

- A written contract covers the subject, duration, purpose, data types and people. It binds the processor to documented instructions, confidentiality, security, help with requests and breaches, audits, and **deletion or return at the end, at the controller's choice**.
- A processor needs the controller's **prior written authorisation, specific or general, for each sub-processor**. Under a general one it must give notice of changes so the controller can object. The same obligations pass down, and the first processor stays fully liable for the next.
- Controllers and processors each keep a [record of processing](https://www.legislation.gov.uk/eur/2016/679/article/30). The controller's includes, where possible, the time limits for erasure. The exemption for organisations under 250 people falls away where processing isn't occasional, as payroll isn't (inferred).

**Guidance.** The EDPB says controllers should have the [identity of every processor and sub-processor readily available](https://www.edpb.europa.eu/system/files/2024-10/edpb_opinion_202422_relianceonprocessors-sub-processors_en.pdf), whatever the risk. For an Account that would include External payroll providers, AWS and any malware scanner that receives file contents (inferred).

**Trade-off.** One retention period set by us is simple, but a processor that decides retention alone starts to look like a controller. Periods offered as documented defaults that an Account's contract adopts, or can shorten, keep the roles clearer at the cost of configuration (inferred).

## Retention

### What the law and guidance ask

- **Law.** Personal data is kept in identifiable form [no longer than necessary for its purposes](https://www.legislation.gov.uk/eur/2016/679/article/5), and the controller must be able to demonstrate that. By default, [the period of storage and who can reach the data](https://www.legislation.gov.uk/eur/2016/679/article/25) must also be limited to what each purpose needs. People asking for access must be told [the period, or the criteria for it](https://www.legislation.gov.uk/eur/2016/679/article/15).
- **Guidance.** The ICO sets [no periods](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/data-protection-principles/a-guide-to-the-data-protection-principles/storage-limitation/). It wants a schedule listing each kind of record, its use and its period, flexible enough for early deletion, with review or automatic deletion at the end. Keeping something "just in case" isn't a justification. Keeping data to meet a legal requirement is.
- **Guidance.** For worker records, [no "one-size-fits-all" period](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/employment-practices-and-data-protection-keeping-employment-records/collecting-and-keeping-employment-records).
- **Guidance.** Organisations that share data should [agree what happens when sharing is no longer needed](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/data-protection-principles/a-guide-to-the-data-protection-principles/storage-limitation/), including each deleting its copy. Moving data offline isn't deletion.
- **Guidance.** The EDPB's 2025 enforcement review asks controllers to [name the legal obligation behind a period in the record of processing](https://www.edpb.europa.eu/system/files/2026-02/edpb_cef-report_2025_right-to-erasure_en.pdf), and to give specific periods in privacy notices.

### Statutory periods in the UK

These bind the employer or company named in each rule, not a system that passes the document on.

| Record                                                     | Minimum period (law)                                                                                                                              | Source                                                                                                                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PAYE: wages sheets, deductions, pay calculations           | 3 years after the end of the tax year                                                                                                             | [PAYE Regulations 2003, reg. 97](https://www.legislation.gov.uk/uksi/2003/2682/regulation/97); [HMRC's guide](https://www.gov.uk/paye-for-employers/keeping-records)                  |
| Statutory maternity pay and its medical evidence           | 3 years after the end of the tax year in which the pay period ends. The employer **must not keep a birth certificate**, only a record of the date | [SMP Regulations 1986, reg. 26](https://www.legislation.gov.uk/uksi/1986/1960/regulation/26)                                                                                          |
| Minimum wage                                               | 6 years from the end of the pay reference period after the one they relate to                                                                     | [NMW Regulations 2015, reg. 59](https://www.legislation.gov.uk/uksi/2015/621/regulation/59)                                                                                           |
| Annual leave entitlement and pay                           | 6 years from when made. **New from 6 April 2026**                                                                                                 | [Employment Rights Act 2025, s. 35](https://www.legislation.gov.uk/ukpga/2025/36/section/35)                                                                                          |
| Working time limits                                        | 2 years from when made                                                                                                                            | [Working Time Regulations 1998, reg. 9](https://www.legislation.gov.uk/uksi/1998/1833/regulation/9)                                                                                   |
| Pension automatic enrolment                                | 6 years; 4 for opt-out notices                                                                                                                    | [2010 Regulations, reg. 8](https://www.legislation.gov.uk/uksi/2010/5/regulation/8)                                                                                                   |
| Right to work: copies of passports and other documents     | Kept securely for **at least 2 years after employment ends**, in a format that can't be altered                                                   | [2007 Order, art. 6](https://www.legislation.gov.uk/uksi/2007/3290/article/6), as amended on 1 October 2026                                                                           |
| Company tax records                                        | Broadly 6 years from the end of the accounting period, longer during an enquiry                                                                   | [Finance Act 1998, Sch. 18 para. 21](https://www.legislation.gov.uk/ukpga/1998/36/schedule/18); [GOV.UK](https://www.gov.uk/running-a-limited-company/company-and-accounting-records) |
| Company accounting records                                 | 3 years for a private company, 6 for a public one                                                                                                 | [Companies Act 2006, s. 388](https://www.legislation.gov.uk/ukpga/2006/46/section/388)                                                                                                |
| Customer due diligence, only if we are a "relevant person" | 5 years after the relationship or transaction ends, **then the personal data must be deleted**, with exceptions                                   | [Money Laundering Regulations 2017, reg. 40](https://www.legislation.gov.uk/uksi/2017/692/regulation/40) (L5)                                                                         |

Periods for bringing claims are not duties to keep records, but the ICO accepts [keeping what a possible claim needs, until it could no longer arise](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/data-protection-principles/a-guide-to-the-data-protection-principles/storage-limitation/), and only what is relevant to it. In England and Wales a contract claim has [6 years](https://www.legislation.gov.uk/ukpga/1980/58/section/5). A discrimination claim to a tribunal has [6 months, or longer if just and equitable](https://www.legislation.gov.uk/ukpga/2010/15/section/123); tribunal limits [rose from 3 months on 1 October 2026](https://www.gov.uk/government/publications/implementing-the-plan-to-make-work-pay-and-employment-rights-act/plan-to-make-work-pay-and-employment-rights-act-timeline-update).

**EU countries.** Employment, tax and social security retention is national law, and [Article 88](https://eur-lex.europa.eu/eli/reg/2016/679/oj) lets each Member State add employment rules. I didn't research any country's periods (L6). A UK retention duty is not an EU "legal obligation": EU GDPR counts only [Union or Member State law](https://eur-lex.europa.eu/eli/reg/2016/679/oj).

### Three ways to set the period in Files

All **inferred**:

| Approach                                                                     | For                                                                            | Against                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| **Delivery period**: a short period after sending, or after download         | Easiest to justify; least exposed in a breach; fits "not the system of record" | The recipient must save what they need, and copies on their devices are outside our control. An unopened file may expire |
| **Period per kind of file**, such as shorter for identity and bank documents | Closest to the ICO's request for a schedule by record type                     | Someone must classify each file, and mistakes set the wrong period                                                       |
| **Statutory period** of 3 to 6 years                                         | Recipients can come back for it                                                | Makes Files a system of record. Needs per-country periods, and each copy needs its own justification (L1)                |

Whichever is chosen, three points hold:

- A **hold** has to be able to outlast expiry. A person can ask that data we no longer need be [kept but restricted because they need it for a legal claim](https://www.legislation.gov.uk/eur/2016/679/article/18) (law), and our own claims may need the same.
- Expiry has to reach backups, old object versions, quarantined uploads and previews, not only the visible file (inferred from the backup guidance below).
- The kind of file and its period belong in the privacy notice, the record of processing and, where we process special category data under UK employment law, the [appropriate policy document](#special-category-and-other-sensitive-data).

## Erasure requests

**When the right applies (law).** [Article 17](https://www.legislation.gov.uk/eur/2016/679/article/17) requires erasure without undue delay when, among other grounds, the data is no longer necessary, consent is withdrawn with no other basis, or it was processed unlawfully. It doesn't apply **to the extent that** processing is necessary for a legal obligation, or for establishing, exercising or defending legal claims.

**Records that must be kept.**

- **Guidance.** A former worker's request can be refused for [salary data the employer must process for HMRC](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/). Refusal can be partial.
- **Inferred.** The exemption protects what is _necessary_ for the duty. If the employer has the document in its payroll or HR system, the copy in Files is hard to call necessary, so the honest answer to a request may be "deleted from Files, kept by your employer until this date" (L1).
- **Inferred.** Under EU GDPR, a UK statutory duty doesn't support the legal obligation exemption. The claims exemption may still apply (L6).

**Who decides (law).** The controller. A processor [assists](https://www.legislation.gov.uk/eur/2016/679/article/28) and acts on instructions. A Worker of an Account who asks us should therefore be passed to their employer, under a process the contract sets (inferred).

**Answering (law).** Without undue delay and within one month, extendable by two for complex or numerous requests. A refusal gives [reasons and the ways to complain](https://www.legislation.gov.uk/eur/2016/679/article/12). The controller must [tell each recipient of the erasure](https://www.legislation.gov.uk/eur/2016/679/article/19), unless impossible or disproportionate. In Files that is whoever the file was sent to, which the download record would show (inferred).

**Backups (guidance).**

- The ICO accepts data staying in backups [until overwritten on a set schedule](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/), if it is put "beyond use" and the person is told clearly.
- The EDPB found half the responding regulators worried about backups, and says organisations should [track erasure requests and apply them again to restored systems](https://www.edpb.europa.eu/system/files/2026-02/edpb_cef-report_2025_right-to-erasure_en.pdf), and be able to show that erasure happened. It may issue further guidance.

**What survives.** A record that a file existed, was sent, opened and deleted is useful evidence of compliance, but names a person. Keeping it after the file is gone needs its own reason and period (inferred, L7).

## Access records

### What must be logged

- **Law.** Neither GDPR lists what an access log holds. The duty is indirect: [demonstrate compliance](https://www.legislation.gov.uk/eur/2016/679/article/5), [secure the data, and make sure staff act only on instructions](https://www.legislation.gov.uk/eur/2016/679/article/32), and document breaches.
- **Guidance.** The ICO's audit framework expects a [log of user access to systems holding personal information, monitoring for anything unusual, and reviews of access rights](https://ico.org.uk/for-organisations/advice-and-services/audits/data-protection-audit-framework/toolkits/accountability/records-management-and-security/).
- **Guidance.** The EDPB says logs can trace [who accessed a file, when, why, and what they did, such as printing, copying or deleting](https://www.edpb.europa.eu/system/files/2023-04/edpb_guidelines_202201_data_subject_rights_access_v2_en.pdf), and that keeping and reviewing them is the controller's responsibility.
- **A useful model that doesn't bind us.** UK [police and other law enforcement bodies must log](https://www.legislation.gov.uk/ukpga/2018/12/section/62) collection, alteration, consultation, disclosure, combination and erasure. The log shows the date and time and, so far as possible, who looked, who disclosed and who received. It may be used only to check lawfulness, self-monitor (including discipline), secure data and for criminal proceedings. The ICO says of those logs that [users shouldn't be able to alter them, few people should see them in full, and they should be reviewed](https://ico.org.uk/for-organisations/law-enforcement/guide-to-le-processing/accountability-and-governance/logging/what-are-the-security-considerations-for-logging/).

**Inferred** content for Files: who (named User, and for which organisation), what (file identifier and kind), the action (uploaded, scanned, sent, viewed, downloaded, refused, withdrawn, expired, erased, held), when, and the network address. Failed attempts matter for spotting misuse. File contents don't belong in the log, and file names may themselves reveal a person or their health. "Downloaded" shows that a file was handed over, not that it was read.

### What people can ask to see

- **Law (EU).** In [_Pankki S_, C-579/21](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:62021CJ0579) (2023), the Court of Justice held that a person may learn the **dates and purposes** of consultations of their data. They have no right to the **identity of the controller's employees** who acted on its instructions, unless that is essential to exercising their rights and the employees' own rights are considered.
- **Law (EU).** The same judgment repeats that a person may learn the **specific recipients** of their data, from its earlier case C-154/21. Payroll providers and Accounts are recipients, as [the definition includes processors](https://eur-lex.europa.eu/eli/reg/2016/679/oj) (inferred for them).
- **Law (UK).** These judgments came after Brexit, so UK courts [aren't bound by them but may have regard to them](https://www.legislation.gov.uk/ukpga/2018/16/section/6).
- **Inferred.** So the log should be searchable by the person a file is about, and hold or imply a purpose, and an export for a Worker should be able to leave out staff names.

### How long to keep the log

**No source I found gives a period** for commercial systems, in either regime. The only near rule is that a log containing personal data needs [its own retention period and lawful basis, and evidence of deletion](https://ico.org.uk/for-organisations/advice-and-services/audits/data-protection-audit-framework/toolkits/personal-data-breach-management/breach-identification-assessment-and-logging/), which the ICO says of breach logs.

Reasons that could support a period, all **inferred**: long enough to find and investigate a late-discovered breach; at least as long as the file itself; long enough to answer a claim about disclosure, up to the 6-year contract limit. Against that, a long log of staff activity is a growing risk and needs a balancing test. A split is possible: a small disclosure record kept longer, and detailed technical logs kept briefly (L7). Appending only, as **History** does, is right for integrity but still needs an end date.

## Security

**Law.** [Article 32](https://www.legislation.gov.uk/eur/2016/679/article/32) requires measures appropriate to the risk, considering the state of the art and cost. It names encryption and pseudonymisation, confidentiality, integrity, availability and resilience, restoring access after an incident, and regular testing. It binds **processors as well as controllers**.

| Measure                | What guidance and enforcement say                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Encryption             | Not absolutely required, but the ICO [recommends it for stored and transmitted personal data](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/security/a-guide-to-data-security/). In transit, [TLS 1.2 or 1.3, HTTPS throughout, and no SSL](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/security/encryption/encryption-and-data-transfer/) |
| Least privilege        | [The minimum access for each role](https://ico.org.uk/for-organisations/advice-and-services/audits/data-protection-audit-framework/toolkits/accountability/records-management-and-security/), reviewed, adjusted for movers and removed for leavers, with end dates where access is temporary                                                                                            |
| Privileged access      | [A list of administrators, and audits of their use](https://ico.org.uk/for-organisations/advice-and-services/audits/data-protection-audit-framework/toolkits/information-and-cyber-security/access-control/)                                                                                                                                                                             |
| MFA                    | [Wherever it is possible](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/security/a-guide-to-data-security/passwords-in-online-services/), and more important where data is sensitive or could cause significant harm                                                                                                                                               |
| Monitoring and testing | [Watch user access for anomalies](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/security/a-guide-to-data-security/security-outcomes/) and test regularly                                                                                                                                                                                                           |
| Preventing misdelivery | The EDPB suggests [a dedicated system instead of email, double checks before sending, and separating creating a file from sending it](https://www.edpb.europa.eu/system/files/documents/2022-01/edpb_guidelines_012021_pdbnotification_adopted_en.pdf)                                                                                                                                   |

**Two penalties worth reading, both involving outsourced processors:**

- **Advanced (March 2025, £3.07m).** The ICO found that [not fully implementing MFA breached Article 32](https://ico.org.uk/media2/gdlfddgc/advanced-penalty-notice-20250327.pdf). About 95% of the data was in applications that had it, and the attacker came in through a customer access point that didn't. Advanced had a working MFA solution but believed customers were unwilling to use it.
- **Capita (October 2025, £14m).** [Weak control of administrator accounts, a 58-hour response to an alert, and penetration tests run once and not shared](https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2025/10/capita-fined-14m-for-data-breach-affecting-over-6m-people/). £6m of it fell on its pensions processor.

**Inferred for the MFA decision.** Exempting Payroll providers or Accounts because they may resist it resembles what the ICO rejected in Advanced. Requiring it for everyone who opens Files is the easiest position to defend. Limiting it to some groups needs a written risk assessment.

**Limits of encryption (inferred).** Storage encryption doesn't protect a file from an authorised User who should not have received it, so it doesn't help with misdelivery. It helps with stolen storage.

**A data protection impact assessment is very likely required.** [Article 35](https://www.legislation.gov.uk/eur/2016/679/article/35) (law) requires one before processing likely to result in high risk. The ICO says [employees may count as vulnerable](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/data-protection-impact-assessments-dpias/when-do-we-need-to-do-a-dpia/), and that a DPIA is needed when vulnerable people combine with another criterion. Another is "sensitive data or data of a highly personal nature", which payroll, bank and identity documents appear to meet (inferred). It should be done **before launch**, by the controller.

## Transfers outside the UK and EU

### When opening a file is a transfer

- **Guidance (UK).** A restricted transfer is [sending personal data, or making it accessible, to a separate legal entity outside the UK](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/international-transfers-a-guide/). The ICO's example is a firm in India given access to data on a UK company's systems. Even small, occasional ones count.
- **Guidance (EU).** The EDPB agrees that [remote access from a third country by a processor is a transfer](https://www.edpb.europa.eu/system/files/2023-02/edpb_guidelines_05-2021_interplay_between_the_application_of_art3-chapter_v_of_the_gdpr_v2_en_0.pdf). An employee working while travelling isn't, but still needs security measures.
- **Inferred.** So `eu-west-2` storage doesn't avoid the transfer rules. A Payroll provider's Country matters, and so does where its staff and sub-processors are. Colleagues employed by a different company of ours abroad are a separate legal entity. A Worker opening their own file abroad is probably not a transfer, as they are neither controller nor processor (L8).

### The routes that apply

| From          | To                                           | Route                                                                                                                                                                                                                                                                                                                                                                               |
| ------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EEA           | UK, including our storage                    | [EU adequacy decision, renewed on 19 December 2025 and expiring on 27 December 2031](https://commission.europa.eu/document/download/b36eedab-43b8-46eb-ac30-a8d1e6e69f51_en?filename=Renewal+UK+adequacy+GDPR.pdf) unless extended                                                                                                                                                  |
| UK            | EEA                                          | [UK adequacy regulations cover each EEA country](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/receiving-personal-information-from-the-eea/)                                                                                                                                                                                          |
| UK            | Another country with UK adequacy regulations | [No further safeguard needed](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/a-guide-to-international-transfers/how-do-we-comply-with-the-transfer-rules-if-were-initiating-the-restricted-transfer/). I didn't check individual countries                                                                                             |
| UK            | Any other country                            | A safeguard under [Article 46](https://www.legislation.gov.uk/eur/2016/679/article/46), usually the [ICO's IDTA, or its Addendum to the EU clauses](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/appropriate-safeguards/what-are-standard-data-protection-clauses-the-uk-idta-and-the-addendum/), **and** a transfer risk assessment |
| Under EU GDPR | Any country without EU adequacy              | The [EU standard contractual clauses](https://eur-lex.europa.eu/eli/dec_impl/2021/914/oj) or another safeguard. The two adequacy lists are separate                                                                                                                                                                                                                                 |

- The [exceptions in Article 49](https://www.legislation.gov.uk/eur/2016/679/article/49), such as explicit consent, look a poor fit for monthly payroll (inferred). Consent is also [difficult to rely on between employer and worker](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/employment-practices-and-data-protection-keeping-employment-records/collecting-and-keeping-employment-records).
- The ICO [planned to update the IDTA and Addendum during 2026](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/appropriate-safeguards/what-are-standard-data-protection-clauses-the-uk-idta-and-the-addendum/). Its page still says to use the current versions.
- Responsibility follows who initiates the transfer. A UK processor sending data to its **own overseas controller** [isn't making a restricted transfer, in the ICO's view](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/international-transfers-a-guide/). The EDPB treats an [EU processor returning data to a third-country controller as one](https://www.edpb.europa.eu/system/files/2023-02/edpb_guidelines_05-2021_interplay_between_the_application_of_art3-chapter_v_of_the_gdpr_v2_en_0.pdf). The two regimes can therefore differ for an overseas Account.

**Product consequence (inferred).** Nothing requires Files to block a country. A recorded transfer route for each Payroll provider, checked before its first file is sent, would be evidence that the rule was applied.

## Special category and other sensitive data

**What counts (law).** [Article 9](https://www.legislation.gov.uk/eur/2016/679/article/9) covers data revealing race or ethnic origin, politics, religion or belief, and trade union membership, plus genetic data, biometric data used to identify someone, health, sex life and orientation.

| In a file                                                   | Special category?                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sickness or maternity details on a payslip or payroll input | Likely health data where it [reveals something about health](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-is-special-category-data/) (inferred for pay lines)                                                                     |
| Trade union subscriptions                                   | Yes: it reveals membership. The ICO names [deducting them from payroll](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-are-the-conditions-for-processing/) as a use of the employment condition                                     |
| Passport photo, name or nationality                         | [Not automatically](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-is-special-category-data/). A photo is biometric only after specific technical processing, and names only if we infer from them. Face matching would change that |
| Salary and bank details                                     | No, but they raise the risk of fraud, so they count towards security and breach risk (inferred)                                                                                                                                                                                                  |
| Criminal record checks                                      | A separate regime, [Article 10](https://www.legislation.gov.uk/eur/2016/679/article/10). Not among the expected files                                                                                                                                                                            |

**The condition (law).** As well as a lawful basis, the controller needs an Article 9 condition. The likely one is [employment, social security and social protection law](https://www.legislation.gov.uk/ukpga/2018/12/schedule/1). In the UK it requires an **appropriate policy document** that explains retention and erasure and how long the data is likely to be kept, and is itself kept until 6 months after the processing stops. The record of processing must say whether those periods were followed. The ICO says the condition [doesn't cover purely contractual employment rights](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-are-the-conditions-for-processing/). In the EU, the condition rests on each Member State's law (L6).

**Inferred.** We can't know what a file contains without reading it, so treating every file as sensitive, as already settled, is the safe design. EU countries may also set conditions for [national identification numbers](https://eur-lex.europa.eu/eli/reg/2016/679/oj) (Article 87), which payroll files carry.

## When a file reaches the wrong person

**It is a personal data breach (law).** The definition includes [accidental unauthorised disclosure](https://www.legislation.gov.uk/eur/2016/679/article/4).

| Duty (law)                                                                                    | Who        | When                                                                                                                                               |
| --------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Tell the controller](https://www.legislation.gov.uk/eur/2016/679/article/33)                 | Processor  | Without undue delay after becoming aware, **whatever the risk**                                                                                    |
| [Tell the regulator](https://www.legislation.gov.uk/eur/2016/679/article/33)                  | Controller | Without undue delay and, where feasible, within **72 hours** of becoming aware, unless risk to people is unlikely. Details can follow in stages    |
| [Tell the person](https://www.legislation.gov.uk/eur/2016/679/article/34)                     | Controller | Without undue delay, if **high risk** is likely, unless later steps mean that risk is no longer likely to materialise or another exception applies |
| [Document it](https://www.legislation.gov.uk/eur/2016/679/article/33): facts, effects, action | Controller | **Every** breach, reported or not                                                                                                                  |

People in the EEA [bring in EU GDPR as well](https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach/personal-data-breaches-a-guide/), and possibly a second regulator (L4).

**When the clock starts (guidance).** When there is [reasonable certainty that data was compromised](https://www.edpb.europa.eu/system/files/2023-04/edpb_guidelines_202209_personal_data_breach_notification_v2.0_en.pdf). If a recipient reports a misdirected file and shows evidence, there is "no doubt" the controller is aware.

**How regulators judge misdelivery (guidance):**

- **No report needed.** A [file seen by one trusted recipient](https://www.edpb.europa.eu/system/files/documents/2022-01/edpb_guidelines_012021_pdbnotification_adopted_en.pdf), bound to secrecy, who reported it at once and confirmed deletion in writing. It held no special category data.
- **Report, and tell people.** [Social security numbers of over 60,000 people emailed by mistake](https://www.edpb.europa.eu/system/files/documents/2022-01/edpb_guidelines_012021_pdbnotification_adopted_en.pdf). Asking the recipients to delete them couldn't be relied on.
- **Trust lowers risk, but doesn't undo the breach.** A [regular supplier may be "trusted"](https://www.edpb.europa.eu/system/files/2023-04/edpb_guidelines_202209_personal_data_breach_notification_v2.0_en.pdf) to return data and not misuse it. It must still be recorded.
- **Copies of identity documents** pointed to a [high risk of identity theft or fraud](https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach/personal-data-breach-examples/) in an ICO example of a hacked mailbox.

**Inferred for Files:**

- A misdirected file withdrawn **before anyone opened it** may leave risk unlikely. The access log is the evidence, so it must be reliable enough to prove that something did _not_ happen.
- A payslip or passport sent to another Worker, or to another Account, is harder to call low risk than one sent to the wrong person at a contracted Payroll provider.
- What helps: withdrawing a file at once, showing who opened it, a simple way for a recipient to say "this isn't for me", and an exportable timeline. Where we are processor, an agreed contact at each Account, as its 72 hours depend on us.

## Unconfirmed

- **Log retention**: I found no UK, EDPB or EU figure for a commercial system. National regulators in EU countries may have published some. I didn't search them.
- **National EU retention periods and employment rules**: not researched.
- **UK adequacy regulations and EU adequacy decisions**, country by country: not checked beyond the EEA and the UK.
- **Whether a new IDTA or Addendum was issued late in 2026**: the ICO's page says not yet, but it may lag.
- **Northern Ireland and Scotland**: several UK rules above cover only Great Britain, or England and Wales.
- **The parties' contracts**, our companies' countries and who engages each Payroll provider: not known to me, and most of the roles above turn on them.

## Questions for a lawyer

1. **L1. Retention of the copy.** Can we rely on short expiry, given that the employer keeps the statutory record? Does any duty attach to our copy, including where an Internal Legal Entity is the employer? Who must confirm that the record is held elsewhere before it expires?
2. **L2. Our roles.** For each kind of Worker, is each of our companies controller, joint controller or processor? For EOR workers, are we and the Account separate or joint controllers, and what do the agreements need to say?
3. **L3. Payroll providers.** Is an External payroll provider our sub-processor or the Account's processor? Do our Account contracts already give general authorisation for sub-processors, and do our provider contracts carry the Article 28 terms? Is any provider a controller under its local law?
4. **L4. EU reach.** Which of our companies and activities fall under EU GDPR? Do we need an [EU representative](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/receiving-personal-information-from-the-eea/), and which regulator would we notify?
5. **L5. Other regimes.** Are we a "relevant person" under the Money Laundering Regulations, or bound by agency or umbrella company rules that set their own periods?
6. **L6. National law.** For each EU country we employ or pay in, what are the retention periods, the basis for health and union data, and any limits on national identification numbers or monitoring staff?
7. **L7. The access log.** What lawful basis and period can we defend, for the disclosure record and for technical logs? May they outlive an erased file, and must staff or their representatives be told or consulted?
8. **L8. Transfers.** What transfer route applies to each Payroll provider, our own companies abroad and overseas Accounts? Is a Worker opening their own file from abroad outside the rules? What is the plan if EU adequacy for the UK lapses?
9. **L9. MFA.** If any group is exempted, what written risk assessment would be enough?
10. **L10. Breach terms.** What notice period should Account and Payroll provider contracts set, and who notifies regulators and Workers when both regimes apply?
11. **L11. Holds.** Who may order a hold, on what grounds, and how is it reviewed so that it doesn't become indefinite retention?
12. **L12. DPIA.** Who carries it out where we are processor for many Accounts, and is one shared assessment enough?
