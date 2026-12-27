/** Today's date in UTC, which Home counts everything from, as Track does. */
export const todayUtc = () => new Date().toISOString().slice(0, 10);
