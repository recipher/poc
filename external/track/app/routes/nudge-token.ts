import { nudgeTokenLoader } from "@poc/nudge/react-router.server";

/**
 * `/nudges/token`: a token for a page with a live Session to hear Track's
 * Nudges, which the platform's forwarder publishes from Track's Events
 * (ADR 0068). The root's auth middleware refuses anyone else.
 * Without the Nudge links, as in tests, it answers 404.
 */
export const loader = nudgeTokenLoader("track");
