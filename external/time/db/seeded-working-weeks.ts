import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

/** A Working week as the seed holds it, at version 0, never removed. */
interface SeededWorkingWeek {
  id: string;
  country: string;
  days: IsoWeekday[];
}

const sundayToThursday: IsoWeekday[] = [1, 2, 3, 4, 7];

/**
 * Time's hand-kept Copy of the 13 Working weeks Holidays seeds
 * (`external/holidays/db/migrations/2026122801_seed_working_weeks.ts`),
 * the Countries timeanddate.com lists with a Working week other than
 * Monday to Friday, as ISO weekdays, for `localSeed` to write at version 0,
 * where no Holidays runs beside Time to announce them. Holidays gives each
 * a random id, so these ids are Time's own: a Holidays Event for the
 * Country, at version 1 or more, outranks the seed's row
 * (`heldWorkingWeek`). Change one list, change the other; drift is
 * harmless, for the same reason.
 */
export const seededWorkingWeeks: SeededWorkingWeek[] = [
  { id: "01KH4WWSEED000000000000001", country: "SA", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000002", country: "OM", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000003", country: "KW", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000004", country: "QA", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000005", country: "BH", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000006", country: "IL", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000007", country: "JO", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000008", country: "SY", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000009", country: "EG", days: sundayToThursday },
  { id: "01KH4WWSEED000000000000010", country: "BD", days: sundayToThursday },
  // Saturday to Thursday.
  { id: "01KH4WWSEED000000000000011", country: "IR", days: [1, 2, 3, 4, 6, 7] },
  // Sunday to Friday.
  { id: "01KH4WWSEED000000000000012", country: "NP", days: [1, 2, 3, 4, 5, 7] },
  // Monday to Thursday, and Saturday.
  { id: "01KH4WWSEED000000000000013", country: "BN", days: [1, 2, 3, 4, 6] },
];
