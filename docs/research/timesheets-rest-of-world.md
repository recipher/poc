# What must a record of time worked hold outside Europe and the Americas?

Research for [What must a record of time worked hold outside Europe and the Americas?](https://github.com/recipher/poc/issues/744), part of [Timesheets: the first version, in Time](https://github.com/recipher/poc/issues/733). Researched 2026-12-14.

This is a lighter scan than [the Europe findings](https://github.com/recipher/poc/blob/research/timesheets-europe/docs/research/timesheets-europe.md) and [the Americas findings](https://github.com/recipher/poc/blob/research/timesheets-americas/docs/research/timesheets-americas.md). For each jurisdiction it answers five questions:

- Which kind of rule applies: (1) content only, any form; (2) a daily start and end with retention; or (3) a certified or real-time system.
- What must be recorded.
- How long it's kept, and who may see it.
- Whether there's any certification, government integration or worker-agreement requirement.
- The penalties, in brief.

Then it covers what v1 couldn't meet. v1 is a compliance record of daily start and end stretches, entered by the Worker, with no approval and no clocking, and an append-only history of edits.

Sources are legislation and official ministry or court sites unless a line says otherwise. Many official PDFs and portals here refused automated fetches. Where a point rests on a secondary source or on memory, the line says so.

## Summary

**None of the ten requires a certified system, a real-time punch, a government integration of time records, or the worker's agreement to the record.** There's nothing like Brazil, Chile or Greece here, and nothing like Mexico's _prueba plena_. All ten are kind 1 or kind 2, and v1 can be the record in all of them. Two findings matter for the map:

1. **Australia keeps employee records for 7 years** (Fair Work Act s.535). That's longer than New York's 6, and the longest time-record retention found outside Poland.
2. **Japan expects an objective record, with self-reporting as the exception.** The MHLW's guideline makes the employer's own observation or an objective record (time card, IC card, PC-use log) the principle. A Worker-entered record is allowed only "when there's no alternative", and then only with explanation to staff, surveys of actual hours, and correction when the self-report diverges from entry or PC logs. v1 is a self-report, so in Japan it's lawful only with those employer-side measures, and corrections must be possible.

| Jurisdiction | Kind                     | What's recorded                                                                                                   | Retention                                         | Who sees it                                  | Certification, integration or agreement              |
| ------------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------- |
| India        | 2 (prescribed registers) | Attendance register-cum-muster roll (Form IX), overtime in Form IV                                                | 5 years after the last entry (secondary)          | Inspector-cum-facilitator                    | None. Electronic registers allowed                   |
| China        | 1 (no national form)     | No national duty to keep attendance records. Wage records only                                                    | Wage records 2 years                              | Labour inspectors, arbitration or the courts | None                                                 |
| Japan        | 2+ (objective method)    | Start and end each working day; hours in the wage ledger                                                          | 5 years (3 under the transitional rule)           | Labour Standards Inspection Office           | None, but self-reporting needs extra measures        |
| Singapore    | 1                        | Working hours, including meal and tea breaks                                                                      | Latest 2 years; leavers' records kept 1 more year | MOM                                          | None                                                 |
| Australia    | 1                        | Hours worked (casual and irregular part-time); overtime hours per day or start/finish                             | **7 years**                                       | Employee (copy on request), FWO inspector    | None                                                 |
| Philippines  | 2                        | Individual daily time record of time in and out, **signed or thumbmarked by the employee for each entry**, in ink | 3 years from the last entry                       | DOLE, at any time                            | Employee's signature on each entry                   |
| UAE          | 1 (generic)              | No specific time record. Worker files and records                                                                 | 2 years after end of service                      | MOHRE                                        | WPS covers wages, not time                           |
| Saudi Arabia | 2                        | Attendance record of arrival and departure                                                                        | Not specified                                     | HRSD inspectors                              | None for time (Qiwa/Mudad cover contracts and wages) |
| South Africa | 1                        | Time worked by each employee (BCEA 3 attendance register or equivalent)                                           | 3 years from the last entry                       | Labour inspector                             | None. Employers with under 5 employees are exempt    |
| Nigeria      | 1 (generic)              | Records of wages and conditions of employment showing compliance                                                  | Not specified                                     | Labour officers                              | None                                                 |

## India

- **Status:** The four labour codes came into force on **21 November 2025**. The central rules were notified on **8 May 2026**: the Wages (Central) Rules, 2026 (G.S.R. 343(E), retitled by corrigendum G.S.R. 629(E), 15 July 2026), and the Occupational Safety, Health and Working Conditions (Central) Rules, 2026 ([PRS, Code on Wages (Central) Rules 2026](https://prsindia.org/billtrack/code-on-wages-central-rules-2026); [PRS, OSH Central Rules 2026](https://prsindia.org/billtrack/the-occupational-safety-health-and-working-conditions-central-rules-2026)). States make their own rules for establishments in their sphere, and several states' rules were still pending.
- **What:** Under the Wages Rules r.51, every establishment keeps three registers "electronically or physically, in the formats appended":
  - Form I, the Employee Register.
  - Form IV, the Register of Wages, Overtime, Advances, Fines and Deductions.
  - Form IX, the Attendance Register-cum-Muster Roll.

  The OSH rules add an overtime register: date, normal hours, overtime hours, rate and amount. Form IX's exact columns weren't checked. It's a daily attendance record with monthly overtime totals, not a mandated start/end time ([Taxmann summary of the Wages Rules](https://www.taxmann.com/post/blog/wages-central-rules-2026-code-on-wages-chapter-wise-guide/); secondary). Shops and Establishments Acts in the states (e.g. Maharashtra, Karnataka) also have attendance and overtime registers. These weren't checked.

- **Retention:** **5 years after the last entry** (r.51; secondary, as the gazette PDF couldn't be read).
- **Who sees:** The Inspector-cum-Facilitator. No worker right to inspect the attendance register was found.
- **Certification, integration or agreement:** None for time records. Establishment registration goes through the Shram Suvidha portal, but registers aren't filed there.
- **Penalties:** Fines under the Code on Wages s.54 for failing to keep records (up to ₹10,000 for a first offence, from memory and not checked). There's compounding for first offences, and higher fines for repeats.

## China

- **What:** No national statute or regulation prescribes an attendance record or its form. The Interim Provisions on Wage Payment (劳部发〔1994〕489号) art. 6 require a written record of each wage payment (amount, date, recipient, signature), kept **at least 2 years** ([full text via Wikisource](https://zh.wikisource.org/wiki/%E5%B7%A5%E8%B5%84%E6%94%AF%E4%BB%98%E6%9A%82%E8%A1%8C%E8%A7%84%E5%AE%9A); secondary copy of an official text). Some provinces add attendance-record duties, such as Guangdong's Wage Payment Regulations (not checked).
- **Evidence:** The Supreme People's Court's Interpretation (I) on labour-dispute cases (法释〔2020〕26号), **art. 42**: a worker claiming overtime pay bears the burden of proving it. However, "劳动者有证据证明用人单位掌握加班事实存在的证据，用人单位不提供的，由用人单位承担不利后果": if the worker shows the employer holds evidence of overtime and the employer doesn't produce it, the employer bears the adverse consequences ([court.gov.cn](https://www.court.gov.cn/fabu/xiangqing/282121.html)). In practice employers keep attendance records as their defence.
- **Kind:** 1. Content follows from the burden of proof, in any form.
- **Certification, integration or agreement:** None. One related approval: special working-hour systems (comprehensive or irregular hours) need the local labour bureau's approval.

## Japan

- **The duty to ascertain hours (since April 2019):** Industrial Safety and Health Act art. 66-8-3 requires employers to ascertain the status of working hours of workers, including managers. The Ordinance on Industrial Safety and Health **art. 52-7-3** sets the method:
  - (1) "タイムカードによる記録、パーソナルコンピュータ等の電子計算機の使用時間の記録等の**客観的な方法その他の適切な方法**" (objective methods such as time-card records or records of computer usage time, or other appropriate methods).
  - (2) The employer must make a record and keep it **3 years** ([e-Gov, art. 52-7-3](https://laws.e-gov.go.jp/law/347M50002000032)).
- **The MHLW guideline** (労働時間の適正な把握のために使用者が講ずべき措置に関するガイドライン, 20 January 2017; [mhlw.go.jp](https://www.mhlw.go.jp/kinkyu/dl/151106-04.pdf)) applies to all workers under the LSA's hours rules. It excludes art. 41 managers and those on deemed-hours systems.
  - **4(1):** The employer confirms and records each worker's **start and end time on each working day** (始業・終業時刻).
  - **4(2), the principle:** Either the employer observes the hours itself, or it uses objective records (time card, IC card, PC-usage records).
  - **4(3), self-reporting (自己申告制), only "やむを得ない場合"** (when it can't be helped). The employer must then:
    - (a) explain correct self-reporting fully to the workers concerned, and (b) to the managers who manage their hours;
    - (c) survey actual hours as needed and correct the record. This is required especially where entry/exit or PC-use data show a "著しい乖離" (significant divergence) from the self-report;
    - (d) check the reasons workers give for being on the premises beyond the hours they reported;
    - (e) not cap the overtime a worker can report, or otherwise discourage accurate reports.
- **Wage ledger:** Labour Standards Act art. 108 and Enforcement Regulations art. 54 require the days worked, hours worked, overtime, holiday and late-night hours in the wage ledger. A false or missing entry is fined **up to ¥300,000** (LSA art. 120, as the guideline notes).
- **Retention:** LSA **art. 109** now says **5 years** for "賃金その他労働関係に関する重要な書類" (important documents on wages and other labour relations), which the guideline counts as including attendance books and time cards ([e-Gov, LSA](https://laws.e-gov.go.jp/law/322AC0000000049)). A transitional provision (supplementary art. 143, from the 2020 amendment) keeps it at **3 years** "for the time being" (from memory, not checked). The ISHA record is 3 years.
- **Who sees:** The Labour Standards Inspection Office. Workers have no specific statutory right of access, but the ISHA record feeds the doctor's interview for long hours.
- **Certification, integration or agreement:** None.

## Singapore

- **What:** For all employees covered by the Employment Act, the records include "Working hours, including duration of meals and tea breaks", plus public holidays and leave ([MOM, Employment records](https://www.mom.gov.sg/employment-practices/employment-records)). Start and end times aren't mandated as such.
- **Form:** "Soft or hard copy, including handwritten."
- **Retention:** For current employees, the latest 2 years. For ex-employees, the last 2 years, kept for 1 year after they leave (MOM; Employment (Employee Records) Regulations, [S 148/2016](https://sso.agc.gov.sg/SL/S148-2016)).
- **Who sees:** MOM inspectors.
- **Penalties:** An offence under the Employment Act, with fines (amounts not checked).
- **Kind:** 1.

## Australia

- **What:** Fair Work Regulations 2009 ([F2009L02356](https://www.legislation.gov.au/F2009L02356/latest/text)):
  - **r.3.33(3):** For a casual or irregular part-time employee paid by time worked, the record "must set out the hours worked by the employee".
  - **r.3.34:** Where overtime attracts a penalty rate or loading, either "the number of overtime hours worked by the employee during each day" or when the employee started and stopped overtime.
  - Full-timers on fixed hours need no hours record beyond overtime.
- **Form (r.3.31):** Legible, in English, readily accessible to an inspector.
- **Accuracy (r.3.44):** The employer must not alter a record "except to correct an error" and must ensure others don't. A person must not make or use an entry they know is false or misleading.
- **Retention:** **7 years** (Fair Work Act s.535(2); FWO record-keeping guidance; the Act's text wasn't fetched). Commentary reads it as 7 years from the record's creation, not from the end of employment.
- **Who sees:** The employee or former employee may inspect and copy their record on request. Copies are due within 3 business days if kept on the premises, or posted within 14 days (r.3.42). FWO inspectors can require production.
- **Penalties:** s.535 is a civil remedy provision (e.g. _FWO v Mai_ [2025] FCA 421), with higher maxima for serious contraventions. Since 1 January 2025, intentional underpayment is a criminal offence (s.327A, from memory and not checked). Under s.557C, if the employer has no compliant record, it bears the burden of disproving the employee's claim.
- **Kind:** 1. Content is set by employee type and form is free.

## Philippines

- **What:** Omnibus Rules Implementing the Labor Code, Book III, Rule X ([lawphil](https://lawphil.net/statutes/repacts/ra1989/omnibus_labor_1989.html)):
  - **s.7:** "Every employer shall keep an individual time record of all his employees", bearing "the signature or thumbmark of the employee concerned" for **each daily entry**. It may be kept by bundy clock, by a timekeeper logging time in and out, or by daily time record forms on which **employees note their own arrival and departure**.
  - **s.8:** "All entries in time books and daily time records shall be accomplished in ink."
  - **s.9:** Managerial staff, officers and field personnel need no individual time record, but daily attendance must still be recorded.
  - **s.10:** Workers paid by results need only production records.
- **Where:** "in or about the premises" of the workplace. "The keeping of the employee's records in another place is prohibited" (s.11). DOLE has relaxed this for electronic records in practice. Not checked.
- **Retention:** At least **3 years from the last entry** (s.12).
- **Who sees:** The Secretary of Labor or authorised representatives, "at any time of the day or night" (s.1).
- **Kind:** 2. Daily time in and out, with the worker's own attestation on each entry. Self-entry is expressly allowed.

## United Arab Emirates

- **What:** Federal Decree-Law 33/2021 art. 13(1) obliges the employer to maintain workers' files and records, under conditions set by the Ministry, for **at least 2 years after the end of service** (via MOHRE employer guidance and secondary copies; the legislation portal refused fetches). Its Executive Regulations (Cabinet Resolution 1/2022) set the hour limits (art. 15: overtime at most 2 hours a day and 144 hours per 3 weeks). They contain **no specific duty to record hours**, apart from a special register for juveniles (art. 4(3)(a)) ([text via shushin.io](https://uae.shushin.io/labourlaw/Cabinet-Resolution-1-of-2022); secondary copy).
- **Integration:** Wages must be paid through the Wage Protection System (art. 16). That's wages, not time.
- **Kind:** 1, and generic. Hours records are prudent evidence for overtime claims.

## Saudi Arabia

- **What:** Labor Law art. 17: the employer keeps at the workplace the records and files the regulations specify, and displays the schedule of hours, breaks, rest days and shift times ([HRSD, Labor Law](https://www.hrsd.gov.sa/en/node/5575978)). The Implementing Regulations art. 5(4) require an "**Attendance Record**: including the attendance and departure to/from the workplace", "whether in hard or soft copies". The model work regulations (art. 28) let the establishment require workers to prove attendance and departure "with any means designated". Overtime needs a written or electronic assignment showing the hours (art. 26) ([HRSD, Implementing Regulations](https://www.hrsd.gov.sa/sites/default/files/2023-02/The%20Implementing%20Regulations%20of%20Labor%20Law%20and%20its%20Annexes.pdf), the 2023 edition). Records are in Arabic (Labor Law art. 9).
- **Status:** Labor Law amendments took effect on 18 February 2025, and the violations schedule was revised (secondary). Whether the 2025 regulations changed art. 5 wasn't checked.
- **Retention:** None specified.
- **Integration:** Qiwa (contracts) and Mudad (wage protection) are government platforms, but neither takes daily time records.
- **Penalties:** Per-violation fines under the ministry's violations schedule (amount for attendance records not found).
- **Kind:** 2. Arrival and departure, in any form.

## South Africa

- **What:** Basic Conditions of Employment Act 1997 **s.31(1)**: every employer keeps a record of at least each employee's name and occupation, "**time worked**", remuneration, and date of birth if under 18. The General Administrative Regulations (R1438) give the forms: a wages register (BCEA 2) and an **attendance register (BCEA 3)**, "or some other record that contains the information" ([acts.co.za, s.31](https://source.acts.co.za/basic-conditions-of-employment-act-1997/bcoe97_31__keeping_of_records.php)).
- **Retention:** **3 years from the date of the last entry** (s.31(2)).
- **Integrity:** "No person may make a false entry" (s.31(3)). One s.31 record satisfies every other employment law's time and pay records (s.31(4)).
- **Scope:** s.31 doesn't apply to employers with fewer than 5 employees (s.2, as reported).
- **Who sees:** Labour inspectors.
- **Penalties:** Compliance orders, with fines in Schedule 2. A false entry is an offence (s.93, from memory and not checked).
- **Kind:** 1.

## Nigeria

- **What:** Labour Act (Cap L1, LFN 2004) **s.75(1)**: "It shall be the duty of every employer to keep such records of wages and conditions of employment as are necessary to show that this Act is being complied with." The Act sets no daily or weekly hour limits: s.13 leaves normal hours to agreement, collective bargaining or wages boards. There's no hours-specific register (via search extracts of the Act; the official PDF is a scan).
- **Retention:** None specified.
- **Penalties:** Small statutory fines (N200 under s.75, as quoted in secondary sources).
- **Status:** A Labour Standards Bill that would replace the Labour Act was still in tripartite drafting as of May 2026 (Nigeria's report to the ILO). Watch it.
- **Kind:** 1, and generic.

## What v1 couldn't meet

**Nothing here bars v1 outright.** No jurisdiction among the ten requires a certified or real-time system, a government integration of time records, or the worker's agreement to the record. v1's per-day start and end stretches meet the strictest content rules: Japan's start and end per working day, the Philippines' time in and out, and Saudi Arabia's arrival and departure. They exceed the hours-only rules in Australia, Singapore and South Africa. The points that constrain v1 are these:

1. **Retention of at least 7 years.** Australia's 7 years (s.535) is the longest found for time records outside Poland's employment + 10. It overtakes New York's 6, so the retention floor should rise to 7 years from the record's creation. India's 5, Japan's 5 (3 transitional), and 3 years in the Philippines and South Africa fall within it. The UAE's 2 years after the end of service and Singapore's extra year after leaving are relative to the end of employment, so purging must count from both creation and employment end.
2. **Japan: a self-reported record is the exception, and the employer must check it.** v1 can be the record, but the guideline puts duties on the employer that v1 should make possible, not block:
   - Administrators must be able to **correct** a Worker's entry after a survey, with the original kept. The append-only history already covers that.
   - Nothing in v1 may **cap or discourage** the hours a Worker enters, such as a maximum entry or a warning that deters reporting. That bears on the open "Limits and rest" question: a flag is fine, a block isn't.
   - **Comparison with objective data** (PC logs, entry gates) is the employer's job and out of scope. A later clocking feature would move Japanese customers onto the principle method.
3. **Philippines: the worker's signature on each daily entry, in ink.** A Worker entering their own times while signed in is the natural electronic analogue of the signature, and the append-only history answers "in ink". Whether DOLE accepts a signed-in entry as the signature (the E-Commerce Act, RA 8792, gives electronic signatures legal effect) wasn't checked. If the map wants certainty, a later ticket could check DOLE's position. The export should show who entered each entry and when.
4. **Corrections by others need the original kept.** Australia forbids altering a record "except to correct an error" (r.3.44), and South Africa forbids false entries. The append-only history meets both. It should record who corrected an entry and why.
5. **Worker access.** Australia gives employees and **former** employees a right to a copy within days (r.3.42). v1's Worker view covers current Workers, but a leaver's access or an export on request needs a path. This is new relative to the Americas findings.
6. **Prescribed register formats.** India's Form IX (attendance-cum-muster roll) and Form IV (overtime), and South Africa's BCEA 3, accept "some other record that contains the information" (South Africa) or electronic registers (India). The inspector export should be able to produce India's form layouts later. It's room for later, not a v1 blocker.
7. **Records at the workplace and in the local language.** The Philippines (on the premises), Saudi Arabia (at the workplace, in Arabic) and Australia (English, readily accessible) are met by an online record an inspector can be shown on site. Arabic labels for Saudi exports are room for later.

## Sources

Primary:

- Japan, Ordinance on Industrial Safety and Health art. 52-7-3 (e-Gov API). <https://laws.e-gov.go.jp/law/347M50002000032>
- Japan, Labour Standards Act art. 109 (e-Gov API). <https://laws.e-gov.go.jp/law/322AC0000000049>
- Japan, MHLW guideline on ascertaining working hours (20 January 2017). <https://www.mhlw.go.jp/kinkyu/dl/151106-04.pdf>
- Singapore, MOM, Employment records. <https://www.mom.gov.sg/employment-practices/employment-records>
- Singapore, S 148/2016. <https://sso.agc.gov.sg/SL/S148-2016>
- Australia, Fair Work Regulations 2009, rr. 3.31–3.44. <https://www.legislation.gov.au/F2009L02356/latest/text>
- Australia, _FWO v Mai_ [2025] FCA 421. <https://www.judgments.fedcourt.gov.au/judgments/Judgments/fca/single/2025/2025fca0421>
- Philippines, Omnibus Rules Implementing the Labor Code, Book III Rule X. <https://lawphil.net/statutes/repacts/ra1989/omnibus_labor_1989.html>
- Saudi Arabia, Labor Law (HRSD). <https://www.hrsd.gov.sa/en/node/5575978>
- Saudi Arabia, Implementing Regulations of the Labor Law and Annexes (HRSD, 2023). <https://www.hrsd.gov.sa/sites/default/files/2023-02/The%20Implementing%20Regulations%20of%20Labor%20Law%20and%20its%20Annexes.pdf>
- South Africa, BCEA s.31. <https://source.acts.co.za/basic-conditions-of-employment-act-1997/bcoe97_31__keeping_of_records.php>
- China, SPC Interpretation (I) on labour-dispute cases, art. 42. <https://www.court.gov.cn/fabu/xiangqing/282121.html>
- India, PRS bill track: Code on Wages (Central) Rules 2026; OSH (Central) Rules 2026. <https://prsindia.org/billtrack/code-on-wages-central-rules-2026>, <https://prsindia.org/billtrack/the-occupational-safety-health-and-working-conditions-central-rules-2026>

Secondary, used where the primary text wouldn't load. Treat these as lower trust:

- India r.51, Form IX and the 5-year retention: Taxmann; OSH overtime register: law-firm commentary.
- China, Interim Provisions on Wage Payment art. 6: Wikisource and fadada copies.
- UAE, Decree-Law 33/2021 art. 13 and CR 1/2022: MOHRE employer guide extracts, shushin.io, Gulf News.
- Saudi Arabia, 2025 amendments and violations schedule: DLA Piper, Pinsent Masons.
- Australia, s.535 7 years and s.327A: FWO guidance and memory; the Act's text wasn't fetched.
- Nigeria, Labour Act s.75 and the Labour Standards Bill: jurist.ng extracts, Nigeria's ILO report (May 2026).
- Japan, the LSA supplementary art. 143 transitional 3 years: memory.
