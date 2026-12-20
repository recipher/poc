# Accrual statutes: Denmark and Japan in detail

**Question.** For the Accrual spec's test cases ([#1031](https://github.com/recipher/poc/issues/1031), under [#1029](https://github.com/recipher/poc/issues/1029)), what do the statutes say on the points [annual-leave-rules-hard-countries.md](annual-leave-rules-hard-countries.md) left open or unverified?

- **Denmark (ferieloven):** how leave is earned each month (2.08 days), where it rounds, and whether a Worker may take leave before it's earned (ferie på forskud), and within what limits.
- **Japan (Labour Standards Act art. 39):** the grant six months after hire and the yearly grants after it. Whether an employer may use one uniform base date instead of each hire date, and how a first grant is brought forward when it does. Proportional grants for part-timers.

**Date.** 2026-12-20.

**Method.** I read the statutes as consolidated on the official portals' open-data feeds, and the official explanatory material behind them:

- **Denmark:** the Act on retsinformation.dk. The Folketing bill's explanatory remarks (L 116, 2017-18), also on retsinformation.dk. The amending act the earlier note hadn't read. The state portal lifeindenmark.borger.dk.
- **Japan:** the Act and its Enforcement Regulations from the e-Gov law API. Pamphlets from the Ministry of Health, Labour and Welfare (MHLW). A Q&A from a prefectural Labour Bureau, which is a local office of the MHLW.

Guidance is not statute, and I say so wherever a claim rests on it. Claims from non-government sources are marked **(secondary)**. Claims I couldn't check are marked **unverified**. Terms in bold capitals (Leave year, Entitlement, Allowance, Balance, Start date and so on) are Time's, from [the Time glossary](../glossary/time.md). "Accrual" is the map's working term. It isn't in the glossary yet.

**Caveat.** This is product research, not legal advice. Both statutes set minimums. In Denmark most of the Act may be varied by a representative collective agreement (§ 3(3)). Neither country's collective agreements were researched.

## Summary

| Point                 | Answer                                                                                                                                                                                                                                                                                                                                                                  | Source                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| DK: earning           | **2.08 days per month of employment** in the ferieår (1 Sept–31 Aug). For employment of less than a month: **0.07 days per calendar day, capped at 2.08 a month**. Days without pay (unpaid sickness, unpaid leave and the like) are taken out of the month before multiplying.                                                                                         | Ferieloven § 4, § 5(1)–(2); L 116 remarks to § 5                                                |
| DK: rounding          | **The statute has no rounding rule.** Days are earned in hundredths (2.08, 1.19, 1.96). A full year is 12 × 2.08 = **24.96**, which the Act and the bill both call "5 weeks". How the 0.04 is reconciled isn't stated. The bill's own worked examples keep two decimals. One rounds a sickness figure to one decimal.                                                   | § 4, § 5; L 116 remarks to §§ 5, 13                                                             |
| DK: when usable       | Earned leave can be taken **from the month after it's earned**.                                                                                                                                                                                                                                                                                                         | lifeindenmark.borger.dk; L 116 remarks to § 7 (October example)                                 |
| DK: forskud           | **Only by agreement**: neither side can demand it. What's taken in advance is **deducted from the paid leave earned afterwards in the same ferieår**. It's limited to **what can still be earned by the end of that ferieår (31 Aug)**, never next year's. If the Worker leaves before it's earned back, the employer may **offset its value** against their final pay. | § 7; L 116 remarks to § 7                                                                       |
| DK: unpaid top-up     | Separately, a Worker **may always take 5 weeks** per taking period. What isn't earned is unpaid.                                                                                                                                                                                                                                                                        | § 15                                                                                            |
| JP: first grant       | **10 working days** after **6 months' continuous service from the hire date** with ≥ 80% attendance.                                                                                                                                                                                                                                                                    | LSA art. 39(1)                                                                                  |
| JP: later grants      | Each year from the **"six-month date"**: 11, 12, 14, 16, 18, then **20 from 6.5 years**, each conditional on ≥ 80% attendance in the year before.                                                                                                                                                                                                                       | art. 39(2)                                                                                      |
| JP: uniform base date | **Allowed if the Worker is never worse off.** The Act itself contemplates leave granted **"from a day before the base date"** (39(7) proviso; Regs art. 24-5). By MHLW guidance: the **shortened period counts as fully attended**, and if any part of the first grant is brought forward, **every later grant date must be brought forward by at least as much**.      | art. 39(7); Regs 24-5, 24-7; MHLW pamphlet; Labour Bureau Q&A citing notice 平6・1・4 基発第1号 |
| JP: part-timers       | Proportional grants for Workers under **30 hours a week** and on **4 days a week or fewer** (or **216 days a year or fewer**). The table runs from **1 to 15 days**. The days are fixed on the base date by **scheduled** working days, and a mid-year change doesn't alter them.                                                                                       | art. 39(3); Regs art. 24-3; Labour Bureau Q&A                                                   |

What it means for the spec's test cases is at the end.

---

## Denmark: ferieloven

Read:

- **Ferieloven, LBK nr 152 af 20/02/2024**, from the [retsinformation.dk XML feed](https://www.retsinformation.dk/eli/lta/2024/152). The feed's metadata marks it **Valid** as of 2026-12-03.
- Its one later amendment, **LOV nr 715 af 20/06/2025 § 7** ([eli/lta/2025/715](https://www.retsinformation.dk/eli/lta/2025/715)). The earlier note left this unread. It only deletes words about **women employed on conscript-like terms** from § 44(3)–(4). It took effect on 1 July 2025 and **doesn't touch earning or forskud**.
- The bill that made the current Act, **L 116 (2017-18), Forslag til lov om ferie**, with its explanatory remarks ([eli/ft/201712L00116](https://www.retsinformation.dk/eli/ft/201712L00116)). Its §§ 4–7 became §§ 4–7 of the Act.

### How leave is earned

- **§ 4.** "En lønmodtager optjener i ferieåret ret til 5 ugers betalt ferie, jf. dog § 5. Ferieåret er det år, der går fra den 1. september til den 31. august." A Worker earns 5 weeks' paid leave in the ferieår, which runs 1 September to 31 August. The dates in the second sentence can't be varied, even by collective agreement (§ 3(1)).
- **§ 5(1).** "Retten til betalt ferie optjenes med 2,08 dage for hver måneds ansættelse i ferieåret … Ved ansættelse i kortere tid end 1 måned sker optjeningen forholdsmæssigt med 0,07 dages betalt ferie for hver dags ansættelse, dog højst 2,08 dage." So 2.08 days for each month of employment in the ferieår. For less than a month, 0.07 days for each day of employment, capped at 2.08.
- **What "month" and "day" mean.** The bill's remarks to § 5 (L 116):
  - The rule carries over the old Act's § 7(1) and the 2015 Executive Order's § 3. That order was "precise" that the 0.07 applies to "a Worker not employed for a whole **calendar month**", capped at 2.08 "per calendar month".
  - The 0.07 is **per calendar day**, not per working day. Example 1: a Worker hired on **15 March** earns 17 calendar days × 0.07 = **1.19 days** for March.
  - Days on which nothing is earned under § 5(2)–(3) are subtracted first. Example 2: a Worker employed all January, without pay for 3 separate sick days, earns (31 − 3) × 0.07 = **1.96 days**.
  - The cap matters: a 30- or 31-day month at 0.07 a day would be 2.10 or 2.17 days, but it's capped at 2.08. The bill uses the same arithmetic in the remarks to § 13 ("(0,07 x (31-1 dage) =) 2,1 … mere end de 2,08 feriedage, som man højst kan optjene pr. måned").
- **Earning is on a 5-day-week basis, whatever the Working pattern.** Remarks to § 5: "Optjeningen vil fortsat være baseret på en 5-dages arbejdsuge". A Worker on 3 days a week earns the same days per week as one on 5. Then, by § 6(2), they **use 5 feriedage for a week off**, as non-working days "indgår i ferien med et forholdsmæssigt antal". The Act doesn't pro-rate a part-timer's days. It pro-rates what a week of leave costs: a week off always uses 5 days.
- **When earning stops (§ 5(2)–(5)).** Nothing is earned while the employer pays no wage for:
  - sickness, except sygeferiegodtgørelse (§ 5(3)–(4));
  - maternity, other leave and time off;
  - lay-off periods under a collective agreement;
  - strikes or lockouts.

  The test is whether the Worker is **legally employed and the employer owes full or partial pay**, not whether they turned up that day (remarks to § 5(2)). This bears on the map's open question about Types that pause Accrual.

- **When earned days can be used.** lifeindenmark.borger.dk ([Holiday allowance](https://lifeindenmark.borger.dk/holiday-allowance), updated 17 Dec 2026): "The Holiday Act allows you to take your holiday as soon as the month after you have earned it". The bill's § 7 example agrees: a Worker taking two weeks in **October** "has at that point only earned … **2.08 days**", i.e. September's earning. So a month's 2.08 days are credited at the end of that month and usable from the 1st of the next.
- **Taking period.** Earned days are taken in the ferieår they're earned in plus **4 months, to 31 December** (§ 6(1)). This is unchanged from the earlier note.

### Rounding

- **Nothing in the Act or its remarks rounds the earned days.** There is no rounding provision in LBK 152, and the bill's examples keep two decimals (1.19, 1.96, 7.92).
- 2.08 is 25 ÷ 12 = 2.0833… already rounded down to two decimals. So a full year at 12 × 2.08 gives **24.96 days**. The Act (§ 4) and the bill (remarks to § 5, "svarende til 5 ugers ferie om året") call that 5 weeks. **How the 0.04 shortfall is treated in practice (rounded up to 25, or left at 24.96) is unverified.** Neither text addresses it.
- The one explicit rounding in the bill is in the remarks to § 13 (replacement leave after sickness): "4,69 feriedage, som afrundes til én decimal, dvs. 4,7 feriedage". That's a different calculation. It shows the drafters round **case by case, not by a general rule**.
- § 15's right to 5 weeks' leave a year, paid or not, is in weeks. The bill's remarks describe the old Act's equivalent right as "**25 dages ferie om året**".

### Ferie på forskud (§ 7)

- **The rule.** § 7(1): "Har en arbejdsgiver og en lønmodtager aftalt, at lønmodtageren kan afholde betalt ferie på et tidspunkt, hvor den endnu ikke er optjent, fradrages den således afholdte ferie i den ret til betalt ferie, som derefter optjenes i det pågældende ferieår. Fratræder lønmodtageren, inden udligning er sket, er arbejdsgiveren berettiget til at modregne med værdien af den afholdte, ikkeudlignede ferie i lønmodtagerens udestående krav på løn og feriebetaling."
- **It's by agreement only.** Remarks to § 7: "Arbejdsgiveren kan derimod ikke ensidigt kræve, at lønmodtageren skal holde betalt ferie helt eller delvist på forskud, ligesom lønmodtageren ikke kan kræve at holde betalt ferie på forskud." Neither the employer nor the Worker can insist. lifeindenmark adds that there's no right to have days beyond 4 weeks paid out ahead of time.
- **The limit is the same ferieår.** Remarks to § 7: "Det vil være en betingelse, at ferien kan optjenes inden for samme ferieår. Den foreslåede bestemmelse giver derfor ikke mulighed for, at lønmodtageren i ét ferieår holder betalt ferie, som først optjenes i et efterfølgende ferieår."
  - The bill's example: a Worker hired on **1 July** can't take 3 weeks' paid hovedferie in August and net it off against the next ferieår. They can earn at most 2.08 × 2 = 4.16 days by 31 August. The rest of the 3 weeks is **unpaid, under § 15**.
  - So at any date, paid leave taken (earned plus forskud) can't exceed **what the Worker will have earned by 31 August** if they stay employed. That's the months left in the ferieår × 2.08, plus what's already earned.
  - A state-sector guide shows the cap shrinking through the year: up to 10 days from September to April, then 8.32 in May, 6.24 in June, 4.16 in July and 2.08 in August. That figure comes from the state's own agreement, not the Act **(secondary: inside.dtu.dk)**.
- **Netting off.** Remarks to § 7: "De forskudte feriedage vil fragå i optjeningen i de efterfølgende måneder indtil de aftalte feriedage, der er givet på forskud, ville have været optjent". The days come off later earning **month by month until earned back**. The bill's worked example: two weeks (10 days) taken in October with 2.08 earned, so **7.92 days** come off later earning.
- **Leaving before it's earned back.** The employer may offset the value of the un-netted days against outstanding pay and holiday pay. It **can't claim any excess back from the Worker** (remarks to § 7(1), 2nd sentence).
- **Company closures (§ 10(3)).** Where the company closes for holiday, a Worker employed for the **whole previous ferieår** who hasn't earned enough must be given the paid leave **in advance**, netted off later "på samme måde som efter § 7". This is the one case where forskud is required, not agreed.
- **Unpaid holiday (§ 15).** Apart from forskud, "En lønmodtager har ret til at holde 5 ugers ferie i hver ferieafholdelsesperiode, uanset om der er optjent ret til betalt ferie". What isn't earned is taken **without pay** (§ 15(2)). A monthly-paid Worker has **4.8% of monthly pay deducted per day** (§ 15(3)). So the Danish answer to "taking more than is earned" has two parts:
  - paid in advance, by agreement, within the ferieår;
  - otherwise unpaid, as of right, up to 5 weeks.

## Japan: Labour Standards Act art. 39

Read:

- **労働基準法 (Act No. 49 of 1947)**, art. 39, from the [e-Gov law API](https://laws.e-gov.go.jp/law/322AC0000000049). The latest amendment listed in the consolidated text is 令和8年7月17日法律第60号 (Act No. 60 of 17 July 2026).
- **労働基準法施行規則 (Enforcement Regulations, MHLW Ordinance No. 23 of 1947)**, arts. 24-3 to 24-7, from the [e-Gov law API](https://laws.e-gov.go.jp/law/322M40000100023). The latest amendment listed is 令和8年3月31日厚生労働省令第57号 (MHLW Ordinance No. 57 of 31 March 2026).
- MHLW guidance, which is not statute:
  - the pamphlet **「年５日の年次有給休暇の確実な取得 わかりやすい解説」** (MHLW, prefectural Labour Bureaus and Labour Standards Inspection Offices, 2019/03), read as attached to a [Kumamoto Labour Bureau release](https://jsite.mhlw.go.jp/kumamoto-roudoukyoku/content/contents/001026539.pdf);
  - the leaflet **「年次有給休暇の時季指定義務」** ([mhlw.go.jp/content/000350327.pdf](https://www.mhlw.go.jp/content/000350327.pdf), 2018.9);
  - the **Miyazaki Labour Bureau**'s annual-leave Q&A ([jsite.mhlw.go.jp](https://jsite.mhlw.go.jp/miyazaki-roudoukyoku/var/rev0/0109/5906/2014925112637.pdf)).

### The first grant and the yearly grants

- **First grant, art. 39(1).** "使用者は、その雇入れの日から起算して六箇月間継続勤務し全労働日の八割以上出勤した労働者に対して、継続し、又は分割した十労働日の有給休暇を与えなければならない。" An employer must give **10 working days** to a Worker who has served **6 months continuously from the hire date** and attended **≥ 80%** of all working days.
- **Later grants, art. 39(2).** The day after six months is the **六箇月経過日** ("six-month date"). From it, each year of service adds days to the 10: +1, +2, +4, +6, +8, then **+10 from 6 years**. That gives **11, 12, 14, 16, 18 and 20** at 1.5, 2.5, 3.5, 4.5, 5.5 and **6.5+ years** from hire.
- **The attendance test.** The proviso to 39(2): no grant is owed for the year starting on a base date if attendance in the year before it was under 80%. Periods off for these count as attended (39(10)):
  - occupational injury or illness;
  - childcare or family-care leave;
  - maternity leave under art. 65.

  (Attendance qualification is out of the map's scope, but it decides whether a grant happens at all.)

- **Base date (基準日), art. 39(7).** The first day of each one-year period counted from the six-month date. Per Worker, by the Start date.
- **Unit.** Working days (労働日). There are no fractions in the statutory grant, so **there's nothing to round**. The pamphlet adds two things:
  - **Half days** are allowed only if the Worker asks and the employer agrees. They aren't in the statute.
  - **Hourly leave**, up to 5 days' worth, needs a labour-management agreement (39(4); Regs 24-4).
- **Expiry.** The claim prescribes after **2 years** (art. 115, from the earlier note). The pamphlet: "前年度に取得されなかった年次有給休暇は翌年度に与える必要があります" (leave not taken in the year before must be given in the next).

### A uniform base date, and bringing a grant forward

- **The statute contemplates early grants.** The proviso to art. 39(7) covers the case where the employer "第一項から第三項までの規定による有給休暇を当該有給休暇に係る基準日より前の日から与えることとしたとき", i.e. gives the statutory leave from a day before its base date. The Act doesn't permit or forbid early grants in so many words. It provides for how the 5-day duty works when an employer makes them, so it assumes they're lawful. (Giving more than the minimum, or giving it sooner, is always lawful. Art. 1(2) makes the Act a floor.)
- **Regulations art. 24-5** sets out the mechanics:
  - **(1)** If 10+ days are granted before the base date, the day they're granted is the **第一基準日 (first base date)**. The 5-day duty runs for one year from it.
  - **(2)** If 10+ days are granted on a base date or first base date, and 10+ days are granted again on a **第二基準日 (second base date)** within a year, the two duty periods overlap. The employer may instead have the Worker take **(months in the combined period ÷ 12) × 5 days** across the whole span.
  - **(3)** After that span, each year from the next day counts as a base date.
  - **(4)** If fewer than 10 days are granted on several early dates (a split grant), the **latest of those dates, on which the total reaches 10**, counts as the first base date.
  - **Art. 24-7:** the annual-leave register must record the first and second base dates. It's now kept for **5 years**. The 2018–19 pamphlets still say 3, which is out of date.
- **Bringing the next grant forward too (MHLW guidance).** The pamphlet, p. 10 (補足): "初年度において法定の年次有給休暇の付与日数の一部を法定の基準日より前倒しで付与した場合には、次年度以降の年次有給休暇の付与日についても、初年度と同じまたはそれ以上の期間、法定の基準日より繰り上げなければなりません。" If part of the first grant is given before its statutory base date, **every later year's grant date must be brought forward by at least the same length of time**.
  - The pamphlet's case 3: hire 2019-04-01. 5 days at hire and 5 more on 2019-07-01 (total 10, so 07-01 is the first base date). The second grant is due **by 2020-04-01 at the latest**, not on the statutory 2020-10-01.
- **The shortened period counts as fully attended (MHLW notice, via a Labour Bureau).** The Miyazaki Labour Bureau Q&A quotes administrative notice **平6・1・4 基発第1号** (4 January 1994): "短縮された期間は全期間出勤したものとみなすものであること". Its example:
  - A company with a **uniform base date of 1 January** grants 10 days to a Worker hired on **1 April**, then 11 on the next **1 January**.
  - The attendance rate for that second grant uses the 9 months actually worked (1 April–31 December). The 3 months cut off (1 January–31 March) count as fully attended.
  - After that, each year from the base date is measured on its own record.

  **I didn't read the notice itself, only this official quotation of it. The exact wording of its other conditions is unverified.**

- **How companies use it (MHLW guidance).** The pamphlet (p. 11) recommends two ways to tame per-Worker dates:
  - **unify base dates** to 1 January or 1 April, so every Worker's grant falls on the same day;
  - **round each Worker's base date to the first of the month** it falls in (e.g. hired 2019-04-10 or 04-20, granted 2019-10-01). This is always earlier than the statutory date, never later.

  Its case 2: hire 2019-04-01, 10 days on 2019-10-01, then 11 days on **2020-04-01** and every 1 April after. The overlapping duty periods may be pooled as 18 months ÷ 12 × 5 = 7.5 days (8 unless half days are used).

- **So the answer is:** one uniform date is allowed, provided that:
  - each Worker's first grant comes **no later** than 6 months after their Start date;
  - each later grant comes **no later** than a year after the one before (in practice, on the uniform date);
  - the days are **at least** the statutory amount for the service the Worker would have had on their own statutory date;
  - the attendance test treats any shortened period as fully attended.

  The usual pattern: a full or partial grant at hire or on the next uniform date, then the next grant on the first uniform date after it, so every later grant arrives early.

### Part-timers: proportional grants

- **Who gets them, art. 39(3) and Regs 24-3.** Workers whose scheduled hours are **under 30 a week** (24-3(1)) and whose scheduled days are **4 or fewer a week** (24-3(4)). Where days aren't set weekly, **216 or fewer a year** (24-3(5)). A full-timer is taken to work **5.2 days a week** (24-3(2)).
- **The table (Regs 24-3(3)).** Days granted by service from hire:

  | Scheduled days a week | Days a year | 0.5 yr | 1.5 | 2.5 | 3.5 | 4.5 | 5.5 | 6.5+ |
  | --------------------- | ----------- | ------ | --- | --- | --- | --- | --- | ---- |
  | 4                     | 169–216     | 7      | 8   | 9   | 10  | 12  | 13  | 15   |
  | 3                     | 121–168     | 5      | 6   | 6   | 8   | 9   | 10  | 11   |
  | 2                     | 73–120      | 3      | 4   | 4   | 5   | 6   | 6   | 7    |
  | 1                     | 48–72       | 1      | 2   | 2   | 2   | 3   | 3   | 3    |

  It matches the MHLW pamphlet's p. 3 table. A Worker on 30+ hours a week gets the full-time table **however few days they work**.

- **Fixed on the base date.** The Miyazaki Labour Bureau Q&A (Q6): the days follow the **scheduled** working days at the base date ("予定の労働日数に応じた日数"). If working days rise during the year, the grant isn't revised. The next base date picks up the change.
- **The 5-day duty** applies only where the **current year's** statutory grant is **10 or more** (pamphlet Q4). Days carried over from the year before don't count. In the table, that's 4-day Workers from 3.5 years and 3-day Workers from 5.5 years.

---

## What this means for the spec's test cases

- **Denmark is true Accrual, and it needs fractions.**
  - Shape: Leave year 1 September. **2.08 days credited at the end of each full calendar month** of employment. For a partial month (the Start date or Leaving date month), **0.07 × calendar days employed**, capped at 2.08. Days on unpaid Types come off first.
  - The Balance has to hold **hundredths of a day**. The current Allowance is whole and half days. A full year comes to **24.96**, not 25, unless the spec chooses to round, and the statute doesn't say to.
  - Earning is on a 5-day-week basis however few days a Worker works, and a week off always uses 5 days. A Working-pattern pro-rating of the earning rate would **under-credit** Danish part-timers, so the Danish Country Policy would need it off.
  - This bears on the open question about pausing Accrual: earning stops on unpaid sickness, unpaid leave, strikes and lay-offs, with a sickness carve-out that counts spells.
- **Forskud is a bounded deficit, not open borrowing.**
  - A Danish Balance may go below what's been earned only by agreement, and only down to **minus what remains to be earned by 31 August**, never into the next Leave year.
  - Time already lets a Balance fall below nothing without refusing anything. A test case could check that the shown "earnable by year end" bound is right.
  - On a Leaving date, an unearned deficit is the employer's to recover from final pay, which is outside Time.
  - Beyond the bound, Denmark's answer is **unpaid** leave (§ 15). That's a different Type or a pay flag, not a deeper deficit.
- **Japan is not Accrual. It's a grant on a per-Worker date.**
  - The statutory shape: an Entitlement of **0 until the Start date + 6 months**, then **10 days granted whole**, then a fresh grant every 12 months, each expiring 2 years after it's granted. The amounts rising with service are gap A, out of scope.
  - The spec's "single grant six months after the Start date" test case is exactly 39(1).
  - The uniform-date variant is lawful only if it's **earlier and never smaller**: a grant at the Start date or on the next uniform date, then one on each uniform date after. So a Japanese Policy with a fixed Leave year start would need a **first-year rule** (grant now, or pro-rata, or the full 10) that never lands later than Start date + 6 months. It would also need the shortened-period attendance rule, if attendance is ever modelled.
- **Japanese part-timers get a lookup, not a pro-rating.**
  - The proportional days come from a fixed table by scheduled days a week (or a year) and service. They're **not** a linear fraction of 10 or 20: 4 days a week gives 7, not 10 × 4/5.2 = 7.7.
  - They're fixed on the grant date, so a later change to the Working pattern doesn't change them.
  - So "pro-rated by a Working pattern against a Full-time week" can't express them. A part-time Country Policy would need its own Allowance per band, which overlaps gap A.

## Claims I could not verify

- **DK:** whether the 24.96 days of a full ferieår are rounded to 25 in practice, and by what rule. Neither the Act nor its remarks says.
- **DK:** the current official _Vejledning om ferie_ (Styrelsen for Arbejdsmarked og Rekruttering) wasn't found. The guidance I found on retsinformation predates the 2020 Act and is marked historic.
- **DK:** the month-by-month forskud cap (10 / 8.32 / 6.24 / 4.16 / 2.08) is from a state-sector employer's guide **(secondary)**. The statutory limit itself (only what's earnable in the same ferieår) is primary.
- **JP:** notice 平6・1・4 基発第1号 wasn't read directly. Its "shortened period counts as attended" rule comes from the Miyazaki Labour Bureau's quotation. The "bring later grants forward by at least as much" rule comes from the MHLW pamphlet, not the notice text.
- **JP:** whether the pamphlet (2019/03) has been reissued with changes. The Regulations it explains were checked against the current consolidated text, and only the register's retention period (now 5 years) differs.

## Sources

- **DK:** Ferieloven, LBK nr 152 af 20/02/2024: https://www.retsinformation.dk/eli/lta/2024/152 (read via `/xml`)
- **DK:** LOV nr 715 af 20/06/2025 § 7: https://www.retsinformation.dk/eli/lta/2025/715
- **DK:** L 116 (2017-18), Forslag til lov om ferie, with its explanatory remarks: https://www.retsinformation.dk/eli/ft/201712L00116
- **DK:** lifeindenmark.borger.dk, Holiday allowance (updated 17 Dec 2026): https://lifeindenmark.borger.dk/holiday-allowance
- **DK (secondary):** DTU, Accrual of holiday and special days of holiday: https://www.inside.dtu.dk/en/human-resources/during-employment/Holidays-and-days-off/The-Danish-Holiday-Act-and-the-holiday-agreement/Accrual-of-holiday-and-special-days-of-holiday
- **JP:** 労働基準法 art. 39: https://laws.e-gov.go.jp/law/322AC0000000049 (read via https://laws.e-gov.go.jp/api/1/lawdata/322AC0000000049)
- **JP:** 労働基準法施行規則 arts. 24-3 to 24-7: https://laws.e-gov.go.jp/law/322M40000100023 (read via https://laws.e-gov.go.jp/api/1/lawdata/322M40000100023)
- **JP:** MHLW, 「年５日の年次有給休暇の確実な取得 わかりやすい解説」 (2019/03), as attached to the Kumamoto Labour Bureau's release: https://jsite.mhlw.go.jp/kumamoto-roudoukyoku/content/contents/001026539.pdf
- **JP:** MHLW, 「年次有給休暇の時季指定義務」 (2018.9): https://www.mhlw.go.jp/content/000350327.pdf
- **JP:** Miyazaki Labour Bureau, 年次有給休暇関係 Q&A: https://jsite.mhlw.go.jp/miyazaki-roudoukyoku/var/rev0/0109/5906/2014925112637.pdf
