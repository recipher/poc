import { getUser } from "@poc/auth/react-router.server";
import { canUse } from "@poc/chrome/apps";
import { data } from "react-router";

import { Trail as TrailView } from "../components/trail";
import { serviceDataContext } from "../data/service.server";
import type { Route } from "./+types/trail";

export function meta() {
  return [{ title: "Trail" }];
}

export async function loader({ params, context }: Route.LoaderArgs) {
  // The root shows anyone else "Not permitted" in place of the page, but a
  // data request reaches the loader without it.
  if (!canUse("service", getUser(context).roles)) {
    throw data(null, { status: 404 });
  }
  const service = context.get(serviceDataContext);
  const [session, pageViews] = await Promise.all([
    service.session(params.sid),
    service.trail(params.sid),
  ]);
  /** A User by `sub`, named by the Management API, or by the `sub`. */
  const named = async (sub: string | undefined) =>
    sub === undefined
      ? undefined
      : { sub, name: (await service.user(sub))?.name ?? sub };
  // Impersonation lasts the whole Session, so any Page view names its
  // Impersonator.
  const impersonator =
    pageViews.find((view) => view.impersonator)?.impersonator ?? undefined;
  const [user, impersonatedBy] = await Promise.all([
    named(pageViews[0]?.user),
    named(impersonator),
  ]);
  return { sid: params.sid, session, pageViews, user, impersonatedBy };
}

/**
 * A Session's Trail (ADR 0037), by its `sid`: the right-hand side of
 * Service's Trail screen.
 */
export default function Trail({ loaderData }: Route.ComponentProps) {
  return (
    <main className="flex min-h-svh flex-col overflow-x-auto p-6">
      <TrailView {...loaderData} />
    </main>
  );
}
