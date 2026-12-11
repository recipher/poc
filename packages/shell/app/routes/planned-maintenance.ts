import { auth } from "../lib/auth.server";

/**
 * `GET /planned-maintenance`: what's planned (ADR 0054), the suite's
 * announcement and each App's, which the Shell's browser side polls, since
 * the root loader doesn't run again while a User stays in one App
 * (`app/lib/planned-maintenance.ts`). It comes through the root's
 * middleware like any page: under the suite's Maintenance it's a 503, and
 * signed out a 401.
 */
export async function loader() {
  return Response.json(
    { planned: await auth.maintenance.planned() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
