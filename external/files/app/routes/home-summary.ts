import { home } from "../lib/home-endpoint.server";

/**
 * `/home`: how much waits for a User in Files, to Home's server with its
 * credential (ADR 0107). The root's middleware refuses anyone else, a
 * signed-in browser included.
 */
export const loader = home.loader;
