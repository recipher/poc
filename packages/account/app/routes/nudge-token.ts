import { nudgeTokenLoader } from "@poc/nudge/react-router.server";

/**
 * `/nudges/token`: a token for a page with a live Session to hear Account's
 * Nudges (ADR 0016). The root's auth middleware refuses anyone else.
 */
export const loader = nudgeTokenLoader("account");
