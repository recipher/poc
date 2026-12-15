# How do parental leave schemes and protected carry-over work in the countries Time serves first?

Research for [#792](https://github.com/recipher/poc/issues/792), on the Time map [#791](https://github.com/recipher/poc/issues/791). It covers the UK, Ireland, the Netherlands, Japan, Guatemala, Germany, Sweden and the US (federal FMLA plus California, New York and Washington). It asks three things of each scheme:

1. How it is counted: the amount per child and its unit, the window and the date it runs from, the earliest start, how it may be split, what happens when the actual date differs from the expected one, and multiple births.
2. Whether annual leave keeps accruing during it, or the employer may reduce it.
3. Whether leave left untaken because of parental leave or long-term sickness carries over, and for how long.

It then says which schemes fit the small set of Policy settings the map leans to, and which don't. The settings are amount per Occasion, unit, window from the Occasion's date, earliest start, and most blocks. It decides nothing.

Sources are legislation and government guidance, cited inline; CJEU judgments for carry-over. Facts checked on 2026-12-15. Anything not confirmed against a primary source is marked **unverified**.

Out of scope, as the map says: pay, eligibility (the Approver's call), and sharing or transfer between parents. They are mentioned only where they change how the leave is counted.

## Short answer

- **The five settings fit most single-parent, birth-anchored schemes.** These include UK paternity leave, Ireland's paternity and parent's leave, Dutch birth and adoption leave, Japan's postpartum paternity leave, Sweden's 10 days, Guatemala's 2 days, and the US bonding entitlements (12 weeks within 12 months).
- **Maternity leave mostly doesn't fit without more settings.** Almost every country:
  - anchors the start to the _expected_ date and the end to the _actual_ date, and moves days between the two when they differ;
  - has a compulsory part after the birth;
  - extends the leave for a premature, multiple or hospitalised birth.
- **Long parental leave doesn't fit either.** Its windows run to a child's age (8 in the Netherlands, Germany and Sweden; 12 in Ireland; 18 in the UK), with per-year caps inside a per-child amount, or blocks counted per calendar year (Sweden).
- **Several schemes are counted in a unit Time doesn't have yet:**
  - hours (the Netherlands counts in multiples of weekly hours; California PDL counts 693 hours);
  - fractions of a day (Sweden: ¼, ½, ¾, ⅛);
  - "weeks" meaning the employee's normal working days (UK, US).
- **Annual leave accrues during maternity leave everywhere surveyed, and nearly everywhere during sickness.** Three exceptions let it shrink during parental leave:
  - Germany's §17 BEEG lets the employer cut it by 1/12 per full month of Elternzeit.
  - US law only requires that leave already accrued is kept.
  - Sweden counts only the first 120 days per child (180 for a single parent).
- **Protected Carry-over varies more than the map assumes:**
  - UK: leave lost to family leave carries into the next leave year only; leave lost to sickness lasts 18 months from the end of its year.
  - Ireland: 15 months for sickness.
  - Germany: the statute gives 3 months; case law reads 15 months into it for sickness.
  - Netherlands: 5 years.
  - Sweden: none; the days are paid out instead.
  - Japan: none; a flat 2-year limitation applies to everyone.
  - Guatemala: none.
  - US: none in law.

  So a protected rule needs its own trigger (sickness, statutory family leave, or both), its own expiry, and no cap. ADR 0073 already anticipates the expiry. The trigger is new.

## United Kingdom

### Point 1: schemes

**Maternity leave** ([gov.uk/maternity-leave/leave](https://www.gov.uk/maternity-leave/leave)):

- 52 weeks: 26 ordinary plus 26 additional.
- Earliest start: the 11th week before the expected week of childbirth (EWC).
- Compulsory: 2 weeks after the birth (4 for factory workers).
- An early birth starts the leave the day after the birth.
- One continuous block. Unused weeks can convert to shared parental leave.

**Paternity leave** ([gov.uk/paternity-pay-leave/leave](https://www.gov.uk/paternity-pay-leave/leave); [SI 2002/2788 reg 5](https://www.legislation.gov.uk/uksi/2002/2788/regulation/5)):

- 1 or 2 weeks. A "week" is the employee's normal working days in a week.
- One block, or two separate weeks.
- Within 52 weeks of the birth. It cannot start before the birth.
- If the baby is early, the window runs from the EWC.
- Twins don't add to it.
- **Changed 6 April 2024** (SI 2024/329): before then it was one block, within 56 days.
- **Changed 6 April 2026** by the Employment Rights Act 2025: it became a day-one right, and may now follow shared parental leave ([gov.uk factsheet](https://www.gov.uk/government/publications/employment-rights-bill-factsheets/employment-rights-bill-factsheet-bereavement-paternity-and-unpaid-parental-leave)).

**Adoption leave** ([gov.uk/adoption-pay-leave/leave](https://www.gov.uk/adoption-pay-leave/leave)):

- 52 weeks.
- UK adoption: starts up to 14 days before the expected placement.
- Overseas adoption: within 28 days of arrival.
- If the placement date moves, the start moves with it; the employee must notify within 28 days.

**Shared parental leave** ([how it works](https://www.gov.uk/shared-parental-leave-and-pay/how-it-works); [booking blocks](https://www.gov.uk/shared-parental-leave-and-pay/booking-blocks-of-leave)):

- Up to 50 weeks, in whole weeks, shared between the parents.
- Within 52 weeks of the birth or placement.
- Up to 3 notified blocks per parent, each with 8 weeks' notice. More only by the employer's agreement.

**Unpaid parental leave** ([gov.uk/parental-leave/entitlement](https://www.gov.uk/parental-leave/entitlement)):

- 18 weeks per child, until the child turns 18.
- At most 4 weeks per child per year.
- In whole weeks, except for a disabled child, where single days are allowed.

**Neonatal care leave** (births from 6 April 2025; [gov.uk/neonatal-care-pay-leave/what-you-get](https://www.gov.uk/neonatal-care-pay-leave/what-you-get)):

- Up to 12 weeks, accruing 1 week per 7 continuous days of neonatal care.
- Within 68 weeks of the birth.
- In blocks of at least a week while the baby is in care; one block afterwards.
- Multiple babies in care at the same time count once.

Also:

- **Bereaved Partner's Paternity Leave:** up to 52 weeks, from April 2026.
- **Bereavement leave:** 2 weeks, from April 2027 (same factsheet).

### Point 2: accrual

Statutory holiday accrues throughout maternity, paternity, adoption and shared parental leave, and during sick leave ([gov.uk/holiday-entitlement-rights](https://www.gov.uk/holiday-entitlement-rights/holiday-pay-the-basics)). The employer may not reduce it.

### Point 3: carry-over

Working Time Regulations 1998 [reg 13](https://www.legislation.gov.uk/uksi/1998/1833/regulation/13), as amended by [SI 2023/1426](https://www.legislation.gov.uk/uksi/2023/1426/made) for leave years starting on or after 1 April 2024:

- **reg 13(14):** leave the worker couldn't take because of "statutory leave" may carry into the _next leave year only_. Statutory leave means:
  - maternity, adoption, paternity, shared parental and unpaid parental leave;
  - parental bereavement, neonatal care and carer's leave.
- **reg 13(15):** leave the worker couldn't take because of sickness may carry over. It must be taken within _18 months_ of the end of the leave year in which it arose.
- **reg 13(16)–(18):** if the employer failed to give the chance to take leave, it carries until the end of the first full leave year after the failure stops.

Uncertain: whether these rules reach the extra 1.6 weeks under reg 13A, or only the 4 weeks under reg 13. The text sits in reg 13.

## Ireland

### Point 1: schemes

**Maternity leave** ([workplacerelations.ie](https://workplacerelations.ie/en/what_you_should_know/leave/maternity-leave/); [Maternity Protection Act 1994, revised](https://revisedacts.lawreform.ie/eli/1994/act/34/revised/en/html)):

- 26 consecutive weeks, plus 16 weeks of additional unpaid leave.
- At least 2 weeks before the end of the expected week of confinement, and at least 4 weeks after the birth.
- A late birth extends the leave by up to 4 consecutive weeks (s.12).
- A birth more than 2 weeks early adds a "premature birth period" (s.8(1A)).
- If the child is in hospital, the leave may be postponed (s.14B):
  - only after 14 weeks have been taken;
  - it resumes within 7 days of discharge;
  - the postponement lasts at most 6 months.
- From 2024, a serious health condition of the mother allows postponement for up to 52 weeks (s.14C).

**Adoptive leave** ([workplacerelations.ie](https://workplacerelations.ie/en/what_you_should_know/leave/adoptive-leave/)): 24 consecutive weeks from the day of placement, plus 16 additional weeks, with 4 weeks' notice.

**Paternity leave** ([workplacerelations.ie](https://workplacerelations.ie/en/what_you_should_know/leave/paternity-leave/)):

- 2 continuous weeks, at any time within 26 weeks of the birth or placement.
- May be postponed if the parent is sick or the child is in hospital.

**Parent's leave** ([workplacerelations.ie](https://workplacerelations.ie/en/what_you_should_know/leave/parent-s-leave/)):

- 9 weeks per parent, for children born or placed from 1 August 2024. It was 7 weeks before then.
- Within 2 years of the birth or placement.
- In blocks of at least a week, with 6 weeks' notice.

**Parental leave (unpaid)** ([workplacerelations.ie](https://workplacerelations.ie/en/what_you_should_know/leave/parental-leave/)):

- 26 weeks per child, before the child turns 12 (16 if the child is disabled).
- At most 26 weeks in any 12 months.
- One block, or 2 blocks of at least 6 weeks, at least 10 weeks apart.
- In days or hours only by the employer's agreement.

### Point 2: accrual

Annual leave accrues during ([workplacerelations.ie](https://workplacerelations.ie/en/what_you_should_know/leave/annual-leave/)):

- maternity, adoptive, paternity, parent's and parental leave;
- certified sick leave;
- the first 13 weeks of carer's leave.

Maternity Protection Act s.22(4) says protective leave isn't treated as annual leave.

### Point 3: carry-over

[Organisation of Working Time Act 1997 s.20(1)(c)](https://revisedacts.lawreform.ie/eli/1997/act/20/section/20/revised/en/html), as substituted in 2015:

- Ordinary carry-over, with the employee's consent: within 6 months of the end of the leave year.
- Leave missed because of certified illness: within 15 months of the end of the leave year.

No explicit statutory carry-over was found for leave missed because of maternity or other protective leave. In practice the employer must let it be taken afterwards ([Merino Gómez](#eu-case-law-carry-over)). **Uncertain** how long it lasts.

## Netherlands

Sources:

- [business.gov.nl, leave schemes](https://business.gov.nl/regulations/leave-schemes/);
- [business.gov.nl, holiday entitlement](https://business.gov.nl/staff/terms-of-employment/holiday-entitlement-for-employees/);
- [rijksoverheid.nl, rights during pregnancy leave](https://www.rijksoverheid.nl/documenten/vraag-en-antwoord/zwangerschap-en-geboorte/rechten-zwangerschapsverlof) and [parental leave](https://www.rijksoverheid.nl/documenten/vraag-en-antwoord/zwangerschap-en-geboorte/recht-op-ouderschapsverlof).

wetten.overheid.nl refused automated reads, so the BW and Wazo articles weren't read directly.

### Point 1: schemes

**Pregnancy and maternity leave (Wazo):**

- At least 16 weeks in total.
- Pregnancy leave: 6 weeks before the due date, 10 for a multiple pregnancy. It must start at least 4 weeks before the due date.
- Maternity leave: at least 10 weeks after the birth, the first 6 of them continuous.
- A late birth extends the pregnancy leave, and the full 10 weeks still follow.
- From the 7th week after the birth, the remainder may be spread over up to 30 weeks, if requested within 3 weeks of the birth.
- A baby in hospital for more than 7 days adds up to 10 weeks.

**Birth leave (geboorteverlof):**

- 1 × the weekly working hours.
- Within 4 weeks of the birth.

**Additional birth leave:**

- Up to 5 × the weekly working hours.
- Within 6 months of the birth, after the birth leave is used.

**Adoption and foster leave:**

- 6 weeks per parent.
- From 4 weeks before to 22 weeks after the child's arrival.

**Parental leave (ouderschapsverlof):**

- 26 × the weekly working hours per child, until the child turns 8.
- 9 weeks of it are partly paid if taken in the child's first year.
- Flexible: hours per day or days per week, with 2 months' notice.
- The employer may change only how the leave is distributed.

### Point 2: accrual

Holiday accrues in full during all of these leaves and during sickness. The employer may not reduce it.

### Point 3: carry-over

- Statutory days lapse 6 months after the end of the year they were earned in (1 July of the next year).
- If the employee couldn't reasonably take them, for example because of long sickness, they last 5 years instead.
- Extra-statutory days lapse after 5 years.

This is the open question in ADR 0081: two expiries, and which one applies depends on _why_ the leave wasn't taken.

## Japan

Sources:

- Labour Standards Act on e-Gov: [Art. 65](https://laws.e-gov.go.jp/api/1/articles;lawId=322AC0000000049;article=65) and [Art. 39](https://laws.e-gov.go.jp/api/1/articles;lawId=322AC0000000049;article=39);
- [MHLW, paternity and childcare leave](https://www.mhlw.go.jp/seisakunitsuite/bunya/koyou_roudou/koyoukintou/ryouritsu/ikuji/paternity/) and [ikumen project](https://ikumen-project.mhlw.go.jp/employee/system/);
- [MHLW check-roudou Q&A on the 2-year limit](https://www.check-roudou.mhlw.go.jp/qa/roudousya/yukyu/q6.html).

### Point 1: schemes

**Maternity leave (LSA Art. 65):**

- Before the birth: on request, from 6 weeks before the expected date (14 weeks for a multiple pregnancy).
- After the birth: 8 weeks, counted from the actual birth.
  - The first 6 weeks are compulsory.
  - After 6 weeks she may work if a doctor agrees.

**Childcare leave (育児休業):**

- Until the child's first birthday.
- With Papa-Mama Ikukyu Plus, until 1 year 2 months.
- Extendable to 1½ and then 2 years if no daycare place is available.
- Up to 2 instalments per child.

**Postpartum paternity leave (産後パパ育休):**

- Up to 4 weeks (28 days), within 8 weeks of the birth.
- In up to 2 blocks, requested together.
- With 2 weeks' notice.
- Work during it is allowed only under a labour–management agreement.

### Point 2: accrual

LSA Art. 39(10) treats childcare leave, family care leave and Art. 65 maternity leave as attendance for the 80% attendance test. That test decides whether paid leave is granted at all: 10 days after 6 months of service, rising to 20.

### Point 3: carry-over

- Every Worker's paid leave lapses 2 years after it was granted (LSA Art. 115, per the MHLW Q&A).
- The 2020 change to Art. 115 didn't alter it.
- There is no protected carry-over for leave missed because of childcare leave or sickness.

## Guatemala

Source: [Código de Trabajo, Decreto 1441, consolidated text (PDF)](https://www.amsclae.gob.gt/wp-content/uploads/2026/08/10.-DECRETO-1441-CODIGO-DE-TRABAJO.pdf).

### Point 1: schemes

**Maternity (Art. 152, as amended by Decreto 64-92):**

- 30 days before the birth and 54 days after, at full pay: 84 days in all.
- Pre-birth days not taken move to after the birth, so she always gets 84 effective days.
- She may start on a medical certificate that the birth is likely within 5 weeks.
- A non-intentional miscarriage or non-viable premature birth halves the leave.
- Illness caused by the pregnancy extends it by up to 3 months.

**Adoption (Art. 152(f)):** the post-partum leave, from the day after the child is handed over.

**Birth of a child (Art. 61(ñ)(3)):** 2 days' paid leave for the worker.

**Lactation (Art. 153):**

- 1 hour a day, for 10 months after the return to work.
- It's a daily reduction, not a block.

### Point 2: accrual

**Vacations (Arts. 130–131):**

- 15 working days after each year of continuous service.
- They require 150 days worked in the year.
- Paid leave and sickness count as days worked.

**During maternity rest (Art. 152(d)):** public holidays and vacation that fall within it are paid as such.

### Point 3: carry-over

- Vacation must be granted within 60 days of the anniversary (Art. 132).
- It isn't accumulable from year to year (Art. 136). On termination, up to the last 5 years can be claimed in cash.
- There is no protected carry-over.

## Germany

Sources:

- [BEEG §15](https://www.gesetze-im-internet.de/beeg/__15.html), [§16](https://www.gesetze-im-internet.de/beeg/__16.html) and [§17](https://www.gesetze-im-internet.de/beeg/__17.html);
- [MuSchG §3](https://www.gesetze-im-internet.de/muschg_2018/__3.html) and [§24](https://www.gesetze-im-internet.de/muschg_2018/__24.html);
- [BUrlG §7](https://www.gesetze-im-internet.de/burlg/__7.html).

### Point 1: schemes

**Mutterschutz (MuSchG §3):**

- **Before the birth:** 6 weeks before the _expected_ date, as certified by a doctor or midwife.
  - She may choose to work during it, and may revoke that choice.
  - The period shortens or lengthens to the actual date.
- **After the birth:** 8 weeks, compulsory.
  - 12 weeks for a premature or multiple birth.
  - 12 weeks, on request, if the child's disability is confirmed within the 8 weeks.
  - An early birth adds the days lost before the birth to the period after it.
- **Miscarriage**, unless she expressly agrees to work:
  - from the 13th week of pregnancy: 2 weeks;
  - from the 17th: 6 weeks;
  - from the 20th: 8 weeks.
  - **Recent**: in force from June 2025 (**date unverified**; the text was confirmed, the commencement date wasn't).

**Elternzeit (BEEG §§15–16):**

- Up to the child's 3rd birthday, per parent and per child.
- Up to 24 months of that may be moved to between the 3rd and 8th birthdays.
- Mutterschutz after the birth counts against the mother's 3 years.
- Each child of a multiple birth carries its own entitlement, even where the periods overlap.
- Part-time work of up to 32 hours a week (averaged over the month) is allowed during it.
- Adoption: up to 3 years from the placement, until the child turns 8.
- 3 blocks (Zeitabschnitte) per parent; more need the employer's consent.
- The employer may refuse a third block that falls between the 3rd and 8th birthdays, for urgent operational reasons.
- Notice: 7 weeks before the 3rd birthday, 13 weeks after it.
- On the first request, the employee must bind themselves to the leave they will take within the next 2 years.
- If the child dies, the leave ends at most 3 weeks later.

Partner leave around the birth (Partnerfreistellung, from the EU Work-Life Balance Directive) had not been enacted as far as could be found. **Unverified**: check before relying on it.

### Point 2: accrual

- **During Mutterschutz:** absence because of a Beschäftigungsverbot counts as employment for annual leave (MuSchG §24). Leave accrues in full.
- **During Elternzeit:** the employer _may_ reduce statutory annual leave by 1/12 for each full calendar month of Elternzeit (BEEG §17(1)).
  - Not if the employee works part-time for the same employer during it.
  - Leave already granted beyond that may be deducted from leave due afterwards (§17(4)).
- **During sickness:** leave accrues in full.

### Point 3: carry-over

- **Ordinary leave:** taken in the calendar year. It carries over only for urgent operational or personal reasons, and must then be taken by 31 March (BUrlG §7(3)).
- **Leave not taken before Mutterschutz or Elternzeit:** must be granted afterwards, in the current or the next leave year (MuSchG §24; BEEG §17(2)).
- **Leave missed because of long sickness:** the BAG reads KHS into §7(3), so it lapses 15 months after the end of the leave year (**unverified**: BAG 9 AZR 353/10, 2012). Since Fraport (C-518/20), it lapses only if the employer gave the chance to take it before the illness.

## Sweden

Sources:

- [Föräldraledighetslag (1995:584)](https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/foraldraledighetslag-1995584_sfs-1995-584/), as amended through SFS 2025:733;
- [Semesterlag (1977:480)](https://data.riksdagen.se/dokument/sfs-1977-480.text);
- Försäkringskassan on [föräldrapenning](https://www.forsakringskassan.se/privatperson/foralder/foraldrapenning) and [the 10 days](https://www.forsakringskassan.se/privatperson/foralder/10-dagar-vid-barns-fodelse).

Sweden splits the _right to be off_ (föräldraledighetslag, with the employer) from the _benefit days_ (föräldrapenning, with Försäkringskassan). Time would track the leave. The benefit days are what Workers count.

### Point 1: schemes

**Mammaledighet (§4):**

- At least 7 weeks before the expected birth and 7 weeks after it.
- 2 weeks are compulsory, before or after.

**Full leave (§5):**

- Until the child is 18 months old, without benefit.
- After that, full leave only while drawing full föräldrapenning.

**Reduced hours:**

- With föräldrapenning (§6): working time drops by ¾, ½, ¼ or ⅛.
- Without it (§7): by up to ¼, until the child turns 8 or finishes the first school year.
  - **Changing**: from 1 July 2028, the second school year.

**Periods (§10):**

- At most 3 periods per _calendar year_.
- A period spanning New Year counts in the year it starts.

**Notice (§13):** 2 months.

**Föräldrapenning (benefit days):**

- 480 days per child (twins: 660).
- 90 days are reserved for each parent.
- Earliest start: 60 days before the expected birth.
- Usable until the child turns 12 or finishes year 5.
- At most 96 days may be kept after the child turns 4 (132 for twins).
- Part days are allowed.

**10 days (tillfällig föräldrapenning vid barns födelse):**

- 10 days per child: 20 for twins, 30 for triplets.
- Within 60 days of the child coming home from hospital.
- Part days at 75, 50, 25 or 12.5%.
- Adoption: 5 days per parent.

### Point 2: accrual

Semesterlag §17a counts these as holiday-earning (semesterlönegrundande):

- pregnancy benefit periods, in full;
- föräldraledighet with föräldrapenning: up to 120 days per child or multiple birth, 180 for a single parent;
- temporary parental leave: 120 days per qualifying year, 180 for a single parent.

Sickness counts up to 180 days in the qualifying year (§17). Past those limits, holiday shrinks pro rata (§7).

### Point 3: carry-over

- Days above 20 may be _saved_ and must be taken within 5 years (§18).
- There is no carry-over for days missed because of sickness or parental leave.
- Unsaved days that couldn't be taken are paid out within a month of the end of the holiday year (§26a). The payout covers only the number of days by which they and the days newly earned exceed 25.
- Sickness _during_ planned holiday can, on request, turn those days back into holiday days to take later (§15).
- **Uncertain**: whether this meets Schultz-Hoff for a Worker sick the whole year. Commentators have argued it doesn't.

## United States

### Federal: FMLA

Sources: [29 CFR 825.120](https://www.law.cornell.edu/cfr/text/29/825.120), [825.200](https://www.law.cornell.edu/cfr/text/29/825.200) and [825.215](https://www.law.cornell.edu/cfr/text/29/825.215). eCFR refused automated reads, so these are Cornell LII's copies.

**Point 1: the scheme**

- 12 workweeks in a 12-month period, for any qualifying reason, including birth and bonding.
- The employer picks how to measure the 12 months, and must apply the method uniformly:
  - the calendar year;
  - a fixed year;
  - forward from the first leave;
  - rolling backward from each day of leave.
- A "workweek" is the employee's normal week, prorated for part-time.
- Bonding must be finished within 12 months of the birth or placement.
- Leave may start before the birth for prenatal care or incapacity.
- Intermittent bonding leave needs the employer's agreement. Intermittent leave for a serious health condition doesn't.
- Spouses at the same employer may be capped at a combined 12 weeks for bonding.
- Multiple births aren't addressed in 825.120.

**Point 2: accrual** (825.215(d)(2))

- An employee "may, but is not entitled to, accrue any additional benefits or seniority during unpaid FMLA leave".
- Benefits accrued before the leave must be available on return.
- There is no statutory annual leave in the US, so PTO accrual is the employer's policy.

**Point 3: carry-over**

None in federal law. Carry-over of PTO is employer policy, subject to state rules on payout.

### California

**Pregnancy Disability Leave** ([2 CCR 11042](https://www.law.cornell.edu/regulations/california/2-CCR-11042)):

- Up to 4 months _per pregnancy, not per year_, for the time actually disabled.
- 4 months means the hours normally worked in 17⅓ weeks: 693 hours for 40 hours a week.
- May be intermittent, tracked in increments of up to an hour.

**CFRA** ([2 CCR 11090](https://www.law.cornell.edu/regulations/california/2-CCR-11090)):

- 12 workweeks in 12 months, and need not be continuous.
- Bonding must finish within 1 year of the birth or placement.
- Bonding blocks are at least 2 weeks, but the employer must allow shorter ones on any 2 occasions.

**Paid Family Leave** ([EDD](https://edd.ca.gov/en/disability/paid-family-leave/)):

- A wage benefit, not job protection.
- Up to 8 weeks in 12 months.
- The child must have arrived in the past 12 months.

### New York Paid Family Leave

Sources: [bonding leave for the birth of a child](https://paidfamilyleave.ny.gov/bonding-leave-birth-child); [2027 updates](https://paidfamilyleave.ny.gov/2027).

- 12 weeks, at any time within 12 months of the birth or placement.
- Job-protected and paid.
- Taken all at once or intermittently, in _full days_. The intermittent cap is days per week × 12.
- A gap of more than 3 months starts a new claim.
- 30 days' notice when foreseeable.

### Washington Paid Family and Medical Leave

Sources: [new parents](https://paidleave.wa.gov/help-center/individuals-and-families/new-parents/); [Parents' Guide](https://paidleave.wa.gov/app/uploads/2021/06/Parents-guide-V.5-FINAL.pdf); [ESD 2025 legislative report](https://esd.wa.gov/media/pdf/4283/2025-annual-paid-family-and-medical-leave-report-finalpdf/download).

- Up to 12 weeks of family (bonding) leave per parent, within 12 months of the birth or placement.
- Each parent gets their 12 weeks, even at the same employer.
- A birth parent may combine it with medical leave: up to 16 weeks, or 18 with an incapacitating pregnancy complication.
- **Changed**: the minimum weekly claim fell from 8 consecutive hours to 4 from 1 January 2026, per the ESD report. **Unverified** that it took effect.

US states don't regulate annual leave accrual or carry-over during these leaves. They are employer policy, as federally.

## EU case law: carry-over

The CJEU reads Article 7 of the Working Time Directive (2003/88) and the Pregnant Workers Directive. This binds Ireland, the Netherlands, Germany and Sweden; it bound the UK until the 2024 regulations restated it.

- **Merino Gómez**, [C-342/01](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62001CJ0342) (2004):
  - A worker must be able to take her annual leave at a time other than her maternity leave.
  - This holds even where a collective agreement fixes everyone's holiday during it.
  - So leave can't be lost to maternity leave.
- **Schultz-Hoff and Stringer**, [C-350/06 and C-520/06](https://eur-lex.europa.eu/LexUriServ/LexUriServ.do?uri=CELEX:62006CJ0350:EN:HTML) (2009):
  - Annual leave can't lapse at the end of the leave year or carry-over period when sickness stopped the worker taking it.
  - It must be paid on termination.
- **KHS v Schulte**, [C-214/10](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=celex:62010CJ0214) (2011), para 44:
  - National law may cap the build-up of leave over several years of sickness with a 15-month carry-over period, after which it lapses.
  - A carry-over period must be substantially longer than the reference period. The 6 months in Schultz-Hoff was too short.
- **Dicu**, [C-12/17](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62017CJ0012) (2018):
  - A period of _parental_ leave need not count as actual work when calculating annual leave.
  - This is why Germany's 1/12 reduction is lawful while a reduction for maternity leave or sickness isn't.
  - **Not re-read in full here**: EUR-Lex served a blank page.
- **Max-Planck and Kreuziger** (C-684/16 and C-619/16, 2018), and **Fraport and St. Vincenz-Krankenhaus**, [C-518/20 and C-727/20](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=celex%3A62020CJ0518) (2022):
  - Leave lapses only if the employer actually enabled the worker to take it.
  - For a worker who falls long-term sick part-way through the year, the 15 months runs only if the employer gave that chance before the illness.

KHS bounds the protected expiry from below: anything clearly longer than the leave year is acceptable, and 15 months is the usual figure. The UK chose 18 months; the Netherlands, 5 years.

## What fits the Policy settings, and what doesn't

The settings are amount per Occasion, unit, window from the Occasion's date, earliest start, and most blocks.

### Fits as it stands

| Scheme                           | Amount                            | Unit                        | Window from the Occasion | Earliest start                       | Most blocks                                |
| -------------------------------- | --------------------------------- | --------------------------- | ------------------------ | ------------------------------------ | ------------------------------------------ |
| UK paternity                     | 2                                 | weeks (normal working days) | 52 weeks                 | the birth                            | 2                                          |
| UK shared parental               | 50                                | weeks                       | 52 weeks                 | the birth                            | 3 (more by agreement)                      |
| UK adoption                      | 52                                | weeks                       | 52 weeks                 | 14 days before placement             | 1                                          |
| Ireland paternity                | 2                                 | weeks                       | 26 weeks                 | the birth                            | 1                                          |
| Ireland parent's leave           | 9                                 | weeks                       | 2 years                  | the birth                            | 9 (weekly blocks)                          |
| Ireland adoptive                 | 24 (+16)                          | weeks                       | 24 weeks from placement  | the placement                        | 1                                          |
| NL adoption and foster           | 6                                 | weeks                       | 22 weeks after arrival   | 4 weeks before arrival               | not limited                                |
| Japan postpartum paternity       | 28                                | days                        | 8 weeks                  | the birth                            | 2                                          |
| Japan childcare                  | until age 1 (1y2m, 1½ or 2 years) | days                        | to the birthday          | the birth                            | 2                                          |
| Guatemala birth (Art. 61ñ)       | 2                                 | days                        | not stated               | the birth                            | 1                                          |
| Sweden 10 days                   | 10 (20 for twins)                 | days, with part days        | 60 days from coming home | the birth                            | not limited                                |
| US FMLA, CFRA, NY and WA bonding | 12                                | weeks (normal workweeks)    | 12 months                | before the birth for FMLA (prenatal) | intermittent by agreement; NY in full days |

### Doesn't fit, by the setting it would need

1. **Two dates per Occasion: expected and actual.** Maternity leave:
   - starts from the expected date (UK 11 weeks before the EWC; DE, NL, SE, JP, IE and GT before the due date);
   - ends by the actual birth;
   - moves days between the two when they differ (DE early birth, NL late birth, IE late birth, GT unused pre-birth days, UK early birth, UK paternity window if early).

   The Occasion would need an expected date and an actual date, with a rule for which each setting runs from.

2. **A compulsory part:**
   - UK: 2 weeks (4 in a factory);
   - Germany: 8 weeks;
   - Japan: 6 weeks;
   - Sweden: 2 weeks;
   - NL: 6 weeks continuous after the birth.

   This is a minimum the Worker can't decline, not a cap.

3. **Amounts that depend on the Occasion's facts:**
   - multiple births (NL 10 weeks before; JP 14 weeks; DE 12 weeks after; SE 660 days and 20 days);
   - premature birth (DE; IE premature birth period);
   - hospitalisation (NL up to 10 weeks; IE s.14B postponement; UK neonatal leave, which _accrues_ 1 week per 7 days in care);
   - a child's disability (DE 12 weeks; UK days instead of weeks; IE age 16).

   Twins are one Occasion, so these are Occasion attributes, not more Occasions.

4. **Windows that end at a child's age, not a span from the date:**
   - UK unpaid parental leave: 18;
   - Ireland: 12 (16);
   - NL: 8;
   - DE: 3, with 24 months movable to 8;
   - SE: 8, 12 or a school year.

   If the Occasion's date is the birth, a span of N years from it covers the birthday cases; the school-year ends don't fit.

5. **Caps inside the amount:**
   - per year (UK 4 weeks per child per year; IE 26 weeks in 12 months);
   - per period (FMLA's 12 weeks in 12 months, which spans Occasions and reasons);
   - after an age (SE at most 96 days after age 4; DE's 24 months after 3).
6. **Block limits not counted per Occasion:**
   - Sweden counts 3 periods per _calendar year_;
   - Germany's third block can be refused only in part of the window;
   - CFRA blocks have a 2-week _minimum_ with 2 exceptions;
   - Ireland requires blocks of at least 6 weeks, at least 10 weeks apart.
7. **Units Time doesn't have:**
   - hours (NL: N × weekly hours; CA PDL 693 hours; CFRA prorated; WA 4- or 8-hour minimum);
   - fractions of a day (SE ¼, ½, ¾, ⅛; Japan in hours under agreement);
   - "weeks" meaning the Worker's normal working days (UK, US).

   ADR 0081 already defers hours until working patterns exist. Shown as weeks of calendar days, the UK and US meaning differs for part-time Workers.

8. **Reduced hours rather than days off:**
   - SE §§6–7;
   - DE part-time up to 32 hours a week;
   - Guatemala's 1 hour a day for 10 months.

   These are a standing change to the working pattern, not Absences.

9. **Leave that reduces another Entitlement:**
   - Germany's 1/12 per full month of Elternzeit;
   - Sweden's limit of 120 or 180 days per child.

   The map lists this under "Not yet specified". Both are lawful under Dicu, and only for parental leave, never maternity leave or sickness.

### Protected Carry-over

| Country     | Trigger                                  | Expiry                                                   | Cap  |
| ----------- | ---------------------------------------- | -------------------------------------------------------- | ---- |
| UK          | statutory family leave (reg 13(14))      | end of the next leave year                               | none |
| UK          | sickness (reg 13(15))                    | 18 months after the end of the leave year                | none |
| UK          | the employer's failure (reg 13(16)–(18)) | end of the first full leave year after the failure stops | none |
| Ireland     | certified illness                        | 15 months after the leave year                           | none |
| Ireland     | maternity and protective leave           | not in statute (Merino Gómez applies)                    | none |
| Netherlands | couldn't reasonably take the leave       | 5 years (instead of 6 months)                            | none |
| Germany     | Mutterschutz or Elternzeit               | end of the next leave year                               | none |
| Germany     | sickness                                 | 15 months, by case law (unverified)                      | none |
| Sweden      | none (sickness during holiday only, §15) | unsaved days paid out                                    | n/a  |
| Japan       | none                                     | the 2-year limit, as for everyone                        | n/a  |
| Guatemala   | none                                     | not accumulable; cash on termination                     | n/a  |
| US          | none in law                              | employer policy                                          | n/a  |

ADR 0073's protected rule (its own rule, days and expiry beside the ordinary ones) fits this. It needs four things:

- **A trigger** naming _why_ the leave went untaken: sickness, statutory family leave, or the employer's failure. The expiry differs by trigger in the UK, Ireland and Germany.
- **Its own expiry in months**: 12, 15 or 18, up to 60.
- **No cap.** None of these limits the days.
- **A source for the untaken days.** The Policy can't know why days went untaken without the Absences that overlapped the Leave year. Even then, the law asks whether the Worker _couldn't_ take them, not whether they _didn't_.

## Recent and coming changes

- **UK:**
  - **6 April 2024:** paternity leave in 2 blocks within 52 weeks (SI 2024/329).
  - **Leave years from 1 April 2024:** carry-over in WTR reg 13(14)–(18) (SI 2023/1426).
  - **6 April 2025:** neonatal care leave.
  - **6 April 2026:** paternity leave and unpaid parental leave became day-one rights (Employment Rights Act 2025), with Bereaved Partner's Paternity Leave.
  - **April 2027:** bereavement leave.
- **Ireland:**
  - **1 August 2024:** parent's leave became 9 weeks.
  - **2024:** maternity postponement for the mother's health (s.14C).
- **Germany:** staggered protection after miscarriage from the 13th week (MuSchG §3(5)); commencement in 2025 **unverified**.
- **Sweden:** the reduced-hours end point moves to the second school year from 1 July 2028.
- **Washington:** a 4-hour minimum claim from 1 January 2026 (**unverified** that it took effect).
- **New York:** benefit figures change every year; the rules above didn't change in 2027.
