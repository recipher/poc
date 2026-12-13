import { auth } from "../lib/auth.server";

/** `/auth/*`: sign-in, through `@poc/auth`. */
export const loader = auth.route.loader;
export const action = auth.route.action;
