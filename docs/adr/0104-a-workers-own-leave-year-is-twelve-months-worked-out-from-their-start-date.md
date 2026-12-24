# A Worker's own Leave year is always twelve months, worked out from their Start date

Status: Proposed

A **Leave year** starts on a day and month the **Policy** sets, the same for every **Worker** on it. Japan, Austria and South Korea run it from each Worker's own hire date, Japan's six months after it. **So a Policy may instead start each Worker's Leave year on their Start date, or up to eleven whole months after it. Every one is a full twelve months, the one holding the Start date included, so with an offset that one begins before the Worker did. Each is worked out from the Start date itself, never from the year before.** The research is in `docs/research/length-of-service-and-anniversary-years.md` and `docs/research/length-of-service-in-leave-products.md`, on the branches `research/length-of-service-statutes` and `research/length-of-service-in-leave-products`.

## How it works

- **One setting**, a fixed day and month or the Start date plus 0 to 11 months, taken whole from the nearest Policy that sets it, as the Leave year is today. An **Account Policy** may have a fixed year under a **Country Policy** that goes by the Start date.
- **The first year is cut down, not cut short.** With an offset of 6 months, a Worker who starts on 1 April 2026 has Leave years from 1 October 2025 and 1 October 2026. Their **Entitlement** in the first is cut down to the part they're employed, as a joiner's on a fixed year is.
- **A month without the date** starts the year on its last day. A Start date of 29 February 2028 gives years from 28 February 2029, 2030 and 2031, and 29 February 2032; one of 31 August 2026 with 6 months gives 28 February 2027, then 29 February 2028. A **Waiting period** ends by the same rule, so one of the same length ends the day before a Leave year starts.
- **A year may run a day over twelve months** from its own first day, as 28 February 2031 to 28 February 2032 does. **Accrual**'s twelfth month runs to the Leave year's last day, so no day falls outside its months.
- **The offset and a Waiting period are independent.** The offset is the whole Policy's and a Waiting period is one **Type**'s. Where they differ, the **Administrator** is shown a note, never refused.
- **Earlier service doesn't move it.** A Worker's **Service date**, the day their **Length of service** counts from where that is before their Start date, changes neither their Leave years nor a Waiting period. Austria's Supreme Court says the same of its leave year (RS0077291).
- **Japan** is an offset of 6 months and a 6-month Waiting period in which nothing is earned until it ends: nothing in the first part year, then the whole Allowance on the day the next begins. This replaces the second variant [0097](./0097-accrual-earns-a-monthly-share-of-the-allowance-not-a-rate-and-a-waiting-period-is-its-own-setting.md) gave it, which would earn 5.5 days of 10 in the part year and could carry them over on top of the first grant.

## Considered Options

- **A short first year**, from the Start date to the day before the first offset date: it and the next would start in the same calendar year, which is how a Leave year is named and addressed (`/my-time-off/:year`), and it would be the only Leave year that isn't twelve months.
- **Starting on the 1st of the next month** where a month has no such date, as the civil codes of Japan and South Korea are read to. The month's last day comes a day earlier, never later, and Japan allows a grant to come early. Following the codes would mean changing how a Waiting period ends too, or a matching pair would be a day apart.
- **Working each year out from the one before**: one short month would move every later year for good.
- **Tying the Waiting period to the offset**: a shorter, longer or missing Waiting period each gives a result an employer may mean.
- **Starting it from the Service date**: a length of service would then always be reached as a Leave year starts, but the Leave year would no longer be the Worker's own from the day they joined, and Austria's rule would be broken.
- **Running a Waiting period from the Service date**: right for a Worker whose contract carried over from another employer, but wrong for one only credited with earlier service, whose wait would end early. An **Adjustment** gives the first their days, as a Waiting period doesn't hold it back.
- **A date set by hand for one Worker**: a second source for what the Start date already says, to keep in step with it.

## Consequences

- A Leave year can no longer be read from the Policy alone: everything that works one out needs the Worker's Start date.
- With an offset, the first Leave year may be named by a calendar year before the Worker joined.
- Changing a Start date moves every Leave year of a Worker whose Policy goes by it, and Workers on one Policy are in different Leave years on the same day.
