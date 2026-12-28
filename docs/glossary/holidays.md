# Holidays

The public holidays of every **Country** and **Region** in the world, as the Holidays **App** keeps them: taken from an outside source by **Sync**, then corrected by hand. And each **Country**'s **Working week**, which **Sync** never touches.

Uses **App** from [Platform](platform.md), and **Administrator** from [Identity](identity.md).

## Language

**Country**:
A country, as ISO 3166-1 lists it, whose **Holidays** are kept.
_Avoid_: Nation, territory, locale

**Region**:
A part of a **Country** that can have **Holidays** of its own, as ISO 3166-2 lists it, such as England, Bavaria or California. A grouping of other **Regions**, such as England and Wales, is not a **Region**.
_Avoid_: Subdivision, state, province, area

**Holiday**:
A public holiday on one date in one year, in one **Country**, kept either for the whole **Country** or for some of its **Regions**. The same holiday in another year is another **Holiday**.
_Avoid_: Bank holiday, public holiday, day off, event

**Working week**:
The days of the week a **Country** works, at least one of them, the same in all its **Regions**. Every **Country**'s is Monday to Friday unless an **Administrator** sets another. It has no dates: a change to it holds for every day, past and future.
_Avoid_: Work week, weekend, business week

**Observed date**:
The date a **Holiday** is actually taken, when that isn't its date, such as the Monday after a **Holiday** that falls on a Sunday.
_Avoid_: Substitute day, in-lieu date, actual date

**Added**:
A **Holiday** an **Administrator** added rather than **Sync**. **Sync** never changes or **Drops** it, even when the outside source lists the same holiday.
_Avoid_: Manual, custom, hand-made

**Removed**:
A **Holiday** taken out of the year's list by an **Administrator** without being deleted. **Sync** never brings it back, but restoring it gives it back to **Sync**, undoing any edits as well.
_Avoid_: Deleted, Archived (a **Worker** or **Account** taken out of use), hidden

**Corrected**:
A **Holiday** an **Administrator** has edited since **Sync** took it. **Sync** leaves it as edited until it is restored.
_Avoid_: Overridden, customised, locked, edited by hand

**Dropped**:
A **Holiday** **Sync** took out because the outside source no longer lists it. It comes back if the source lists it again. It cannot be restored by hand.
_Avoid_: Removed (an **Administrator**'s doing), Deleted, expired

**Sync**:
Taking one year's **Holidays** for every **Country** and **Region** from the outside source into the Holidays **App**, started by an **Administrator**. It never changes a **Corrected** **Holiday** and never brings back a **Removed** one.
_Avoid_: Import, refresh, load, fetch

**Country-year**:
One **Country**'s **Holidays** for one year, however many it has: what **Sync** takes for each **Country**, and what another **App** holds of Holidays. Another **App** holds a **Country-year** once it has reached it, even with no **Holidays** in it.
_Avoid_: Holiday year, calendar, holiday list
