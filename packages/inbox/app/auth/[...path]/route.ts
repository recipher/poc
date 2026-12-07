import { auth } from "../../lib/auth.server";

/** Sign-in's own pages and Auth0's callback: `/auth/*` (ADR 0004). */
export const GET = auth.handler;
export const POST = auth.handler;
