# Holidays

The public holidays of every **Country** and **Region** in the world, as the Holidays **App** keeps them: taken from an outside source by **Sync**, then corrected by hand.

Uses **App** from [Platform](platform.md), and **Administrator** from [Identity](identity.md).

## Language

**Country**:
A country, as ISO 3166-1 lists it, whose **Holidays** are kept.
_Avoid_: Nation, territory, locale

**Region**:
A part of a **Country** that can have **Holidays** of its own, as ISO 3166-2 lists it, such as England, Bavaria or California.
_Avoid_: Subdivision, state, province, area

**Holiday**:
A public holiday on one date in one year, in one **Country**, kept either for the whole **Country** or for some of its **Regions**. The same holiday in another year is another **Holiday**.
_Avoid_: Bank holiday, public holiday, day off, event

**Observed date**:
The date a **Holiday** is actually taken, when that isn't its date, such as the Monday after a **Holiday** that falls on a Sunday.
_Avoid_: Substitute day, in-lieu date, actual date

**Removed**:
A **Holiday** taken out of the year's list by an **Administrator** without being deleted: it can be restored, and **Sync** never brings it back.
_Avoid_: Deleted, Archived (a **Worker** or **Account** taken out of use), hidden

**Sync**:
Taking one year's **Holidays** for every **Country** and **Region** from the outside source into the Holidays **App**, started by an **Administrator**. It never undoes what an **Administrator** changed by hand.
_Avoid_: Import, refresh, load, fetch
