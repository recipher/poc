# A Region Policy sits below its Country's, and an Account Policy may hide it

In the USA, Canada, India, China and Pakistan most statutory leave is set by a state or province, which one **Country Policy** can't say. **So a Policy may be for one Region, between its Country's and an Account's, and an Account may have a Policy for one Region too. The layers are Default, Country, Region, Account, and Account in a Region. Each still replaces a Type's settings whole, so an Account Policy for a whole Country hides what a Region Policy says of the same Type. Time points that out and refuses nothing.** An Account giving 3 sick days across the USA wins over California's 5 until an **Administrator** gives it a Policy for California.

## How it works

- **A Region is ISO 3166-2**, as a **Worker**'s and a **Holiday**'s already are.
- **Hidden is hidden whole**: what an Account Policy for a whole Country leaves to the layers above, such as a **Type**'s **Unit**, comes from its Country's, never its Region's, so its amounts mean the same in every Region and its page shows what its Workers get.
- **What's hidden is shown**: on both Policies' pages, and before a Region Policy, or a Type on one, is added, with the Accounts it won't reach, until the Account's Policy for that Region sets the Type.
- **A Region Policy may withdraw** a Type its Country offers, as a Country Policy may one the Default offers. An Account's may not withdraw what the layers above it offer.
- **A Worker with no Region** has their Country's rules, and is listed where the Country has a Region Policy, or their own Account has a Policy for one of its Regions, as either may be meant for them.
- **A move of Region** is treated as a move of Country is ([0106](./0106-when-a-leave-year-moves-closed-years-stay-and-the-one-after-them-is-cut-down.md)).

## Considered Options

- **The Region below the Account**, so that the law always wins: it would also override every Account that gives more.
- **Whichever gives more**: two amounts compare, but not two sets of Unit, **Accrual**, **Waiting period** and carry-over.
- **Account Policies for a Region in place of Region Policies**: no new layer, but every Account would repeat each state's law, and an **Unallocated** Worker has no Account.

## Consequences

- Workers can get less than their Region's law while a note goes unread. Time can't promise compliance, as with any Policy that gives less than the layer above.
- **A server from before Region Policies can't see them.** While it runs beside a newer one during a deploy, or after a rollback, it refuses neither a change to the Unit of a Type a Region's Policy leaves to its Country's, which would read the Region's amounts in the other Unit, nor removing a Country's Policy with a Region's under it. Until every server is newer, nobody should change a Country's Unit or remove its Policy where a Region has one.
- Cities and free zones with rules of their own, such as New York City and Dubai's DIFC, aren't Regions. An Account Policy is the workaround.
