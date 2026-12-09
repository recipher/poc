import { Trail as TrailView } from "../components/trail";
import { serviceDataContext } from "../data/service.server";
import { nameOf, requireServiceViewer } from "../lib/trails.server";
import type { Route } from "./+types/trail";

export function meta() {
  return [{ title: "Trail" }];
}

export async function loader({ params, context }: Route.LoaderArgs) {
  await requireServiceViewer(context);
  const service = context.get(serviceDataContext);
  const [session, pageViews] = await Promise.all([
    service.session(params.sid),
    service.trail(params.sid),
  ]);
  /** A User by `sub`, named by the Management API, or by the `sub`. */
  const named = async (sub: string | undefined) =>
    sub === undefined ? undefined : { sub, name: await nameOf(service, sub) };
  // Impersonation lasts the whole Session, so any Page view names its
  // Impersonator.
  const impersonatorSub =
    pageViews.find((view) => view.impersonatorSub)?.impersonatorSub ??
    undefined;
  const [user, impersonatedBy] = await Promise.all([
    named(pageViews[0]?.userSub),
    named(impersonatorSub),
  ]);
  return { sid: params.sid, session, pageViews, user, impersonatedBy };
}

/**
 * A Session's Trail (ADR 0037), by its `sid`: the right-hand side of
 * Service's Trails, beside the search (`trails.tsx`).
 */
export default function Trail({ loaderData }: Route.ComponentProps) {
  return <TrailView {...loaderData} />;
}
