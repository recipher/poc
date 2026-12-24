# A Leave year has one Allowance, and a Policy chooses which year a Step counts from

Status: Proposed

An **Allowance** may grow with a **Worker**'s **Length of service**, as in Japan, Austria, South Korea and many contracts. A length of service can be reached partway through a **Leave year**: on a fixed year usually, and on a Worker's own year where they have a **Service date**. **So a Policy lists Steps, each a length of service and the whole Allowance from then on, and a Leave year still has one Allowance throughout, never a blend of two. A Policy chooses whether a Step counts for the whole of the Leave year it's reached in, the default, or from the next.** The research is in `docs/research/length-of-service-and-anniversary-years.md` and `docs/research/length-of-service-in-leave-products.md`, on the branches `research/length-of-service-statutes` and `research/length-of-service-in-leave-products`.

## How it works

- **Steps** are part of a **Type**'s settings, for one counted per Leave year, and are set whole at each layer. Each has a threshold in years and whole months, and gives a total, more than the one before. The Type's own Allowance is what a Worker has before the first.
- **One choice for all of a Type's Steps.** It decides the day length of service is measured on:
  - **The Leave year it's reached in**: the last day the Worker is employed in the year, its end or their **Leaving date** if sooner.
  - **The next Leave year**: the first day they're employed in the year, its start or their **Start date** if later.
- **A Step reached on the day measured counts**, so one reached on a year's first day counts for that year under both. Where every Step lands on one, as in Japan, the choice changes nothing.
- **The Allowance is the Worker's as any other is.** Upfront, all of it is theirs from the start of the year, before the Step's own date. Under **Accrual**, every month earns a twelfth of it, the months before the Step included. It is cut down and pro-rated as an Allowance without Steps is.
- **A Worker who leaves before reaching a Step doesn't get it.** Entering a Leaving date can therefore lower the Allowance as well as cut it down, and leave already taken may then be over the **Balance**.
- **A Worker who joins with the service already** has the Step from their Start date, under both.
- **An Account Policy may choose the later year** where its **Country Policy** chooses the earlier. The **Administrator** is shown a note, never refused, as they are where its Steps give less.

For example, an Allowance of 29 days rises to 30 at 5 years, on a Leave year from 1 January, for a Worker who started on 1 July 2026. By the year it's reached in, they have 30 for all of 2031; by the next, 29 in 2031 and 30 from 2032. If they leave on 31 March 2031, they have 29 cut down to the days employed, under both.

## When the Leave year has closed

- **A Carry-over stores the Steps too**: the Type's own Allowance, its Steps and which year they count from, as the **Effective Policy** had them on the day it's made, beside the Allowance they gave. A closed year reads that Allowance.
- **A corrected date picks the Step again**, from the stored Steps, when the **Start date**, **Service date** or Leaving date changes. The Allowance can go down as well as up. An Allowance of 25 rises to 26 at 5 years, on a Leave year from 1 January, for a Worker who started on 1 March 2027. 2028 closes at 25; a Service date of 1 March 2023, entered in 2029, makes it 26.
- **It reaches every closed year whose stored Steps now give another Allowance**, however long ago, as well as those [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md) fixes again already, then runs on down the chain. The rest are left alone. Days added to an old year carry by its own stored rule, so they may already have lapsed.
- **No change to a Policy reaches it**: not to its Steps, nor to which year they count from, nor a move of **Country** or **Account**. A year that closed before its Type had Steps stores none, and a corrected date doesn't change its Allowance.
- **A Tier's cap doesn't grow with a Step.** It is cut by the part of the year employed and the **Working pattern**, as [0088](./0088-a-carry-over-rule-has-one-or-two-tiers-each-capped-pro-rata-and-kept-up-to-five-years.md) has it, never by the size of the Allowance.
- **Nobody is told**, as when any Carry-over is fixed again. Its **History** shows the Allowance before and after, by System, with "Service date changed" as a new cause beside 0073's.

## Considered Options

- **Blending the two by calendar days**: no statute researched does it, and it would put two Allowances in one year, which [0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md) counted against effective-dated Policies. For a Step of one day, rounding up to a half day hides most of it: 29 to 30 on 1 July comes to 29.504, rounded up to 30.
- **Topping up on the day the Step is reached**: the extra would need a date of its own in an upfront year, and leave booked against it earlier would show as beyond what's theirs.
- **No choice, always the year it's reached in**: simpler, and never late, but up to a year early, and contracts differ. The four products that document what happens all make it a setting.
- **Defaulting to the next year**: up to a year late, where South Korea lets no Worker lose by a common year.
- **Austria's common-year rule**, the calendar year most of the working year falls in, as a third choice: the law lets an agreement use it but doesn't require it, and the default is at least as generous. It can be added later without changing the other two.
- **A rule, such as "1 more day every 2 years, up to 25"**, or Steps that each add to the last: a list of totals covers every case and shows what a Worker gets without a sum.
- **Storing only the Allowance a Step gave**: a corrected date would pro-rate a closed year afresh but keep a Step chosen by the old one, leaving every late Service date to an **Adjustment**.
- **Correcting only the last closed year**, or only ever upwards: the first leaves earlier years wrong where their days still carry, and the second keeps a mistyped date's extra days for good.

## Consequences

- An Allowance can no longer be read from the Policy alone: it needs the Worker's Start date, Service date and Leaving date.
- Changing any of those dates can change the Allowance of a Leave year still open. It can change a closed one's too, and the days carried out of it, after the Worker has seen them.
- Where a Type has both Steps and two **Tiers**, as a Dutch one might, one cap can't fit every Step. With 20 statutory days and an extra 5 that Steps raise to 10, an extra cap of 5 lets extra days lapse. One of 10 can keep statutory days as long as extra ones for a Worker below the last Step. Setting it for the highest Step is never short.
