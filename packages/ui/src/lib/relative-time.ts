import { formatMoment } from "./moment.ts";

export { relativeTime } from "./moment.ts";

/** For an App that draws its own `<time>`: `components/moment` does both. */
export const exactTime = (at: Date) => formatMoment(at);
