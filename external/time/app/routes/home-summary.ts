import { home } from "../home/home.server";

/** `/home`: what Home's server reads of Time, and nobody else. */
export const loader = home.loader;
