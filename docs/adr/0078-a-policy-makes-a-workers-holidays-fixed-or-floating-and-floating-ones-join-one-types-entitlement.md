# A Policy makes a Worker's Holidays Fixed or Floating, and Floating ones join one Type's Entitlement

A **Worker**'s **Holidays** aren't **Working days** ([0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md)), so they're days off on their dates, outside every **Entitlement**, and an **Allowance** never includes them. Some employers instead give the Holidays as days to take whenever the Worker likes. **So a Policy's Holidays setting is Fixed, as before, or Floating.** It is inherited like the **Leave year**: the lowest **Policy** that sets it wins, either way, and Holidays are Fixed where none does. Floating Holidays are Working days, and as many days as the Worker has Holidays in a Leave year are added to the Entitlement of one **Type** the Policy names, normally Annual leave, beside its Allowance. They're used, carried over and lapsed as that Type's other days are.

- **The count is the Worker's own Holidays**: their **Country**'s and **Region**'s, by their observed date, on a day of their **Working week**, between their **Start date** and **Leaving date**, exactly rather than pro rata. It is worked out when read ([0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md)), so a Holiday that **Sync** adds mid-year adds a day, and a Worker who moves Country gets the new Country's count for the whole year, as they get its Allowance.
- **All or nothing.** Every one of a Worker's Holidays floats, or none does. Their **Legal Entity**'s **Closures** stay days off either way, and are how an employer keeps certain dates shut under Floating ([0082](./0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)).
- **Worked Holidays give nothing back.** Under Fixed, a Holiday the Account works is one more Working day and one fewer day off: what its Workers are owed is the Account Policy's Allowance, or an **Adjustment**, to say. Under Floating, Worked Holidays do nothing, and the Holiday is counted like any other.
- **Shown by name.** A Floating Holiday is a Working day labelled with its Holiday, as a Worked Holiday is, so the Worker sees where the days came from.

## Considered Options

- **A Type of its own** for the Holidays, with its own Balance: two balances to keep for what, to the Worker, is more Annual leave.
- **Some Holidays fixed, the rest floating**, chosen per Holiday: Closures already fix the dates an Account shuts.
- **Set on the Account in Entities**, beside its Closures and Worked Holidays: a Policy already decides what a Worker is owed, and an Account Policy is per Account and Country, as Holidays are.
- **A Worked Holiday adding a day to the Entitlement**: Worked Holidays say when an Account works, not what its Workers are owed.
- **Counting Floating Holidays pro rata** to the part of the year employed, as the Allowance is: a December starter would be owed a fraction of Holidays they mostly missed, or none of the Christmas ones they're there for.

## Consequences

- Changing whether a Worker's Holidays are Floating, by a Policy edit or a change of their Effective Policy, changes which days are Working days, so it **Recounts** their days to come, as a calendar change does, under 0066's rules: open Absence written to today first. It's the first Policy change that touches `time_off_days`. Days gone keep their count, while the whole Leave year's Entitlement moves at once, the year it's made in reading oddly.
- A **Carry-over** ([0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md)) stores the year's Floating Holidays beside its Allowance, so a later Holiday or Policy change never reaches a closed year.
- Under Floating, a Holiday is a Working day for a **Timesheet** too: one a Worker whose Timesheet is Required neither records, marks **Not worked** nor takes off turns **Missing**.
- A UK Policy giving 28 days "with bank holidays" sets an Allowance of 20 under Fixed, and 20 again under Floating: the Holidays are added beside it either way.
