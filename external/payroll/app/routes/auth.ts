import { auth } from "../lib/auth.server";

export const loader = auth.route.loader;
export const action = auth.route.action;
