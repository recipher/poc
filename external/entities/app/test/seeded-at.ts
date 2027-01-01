/**
 * When every test database's seed ran (`vitest.global-setup.ts`). The seed
 * counts its Schedules and the Country-year it leaves out from today, and
 * its Holidays' fixture covers 2026 to 2028, so on the real date what it
 * made would change with the year. A test of what it made, or that runs it
 * again, sets its clock to this.
 */
export const databaseSeededAt = new Date("2026-12-11T12:00:00Z");
