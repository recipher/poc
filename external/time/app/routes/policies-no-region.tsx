import { ShellLink } from "@poc/frame/react-router";
import { Pager } from "@poc/ui/components/pager";
import { Link, useLocation } from "react-router";

import { BackToPolicies } from "../components/policy-page";
import { WorkerPlace } from "../components/worker-place";
import { policiesDataContext } from "../data/policies.server";
import { viewOf } from "../data/policy-page.server";
import { requirePolicies } from "../lib/sections.server";

import type { Route } from "./+types/policies-no-region";

/** The Workers with no Region where their Country or Account has a Policy for one, a page at a time. */
export async function loader({ request, context }: Route.LoaderArgs) {
  await requirePolicies(context);
  return context
    .get(policiesDataContext)
    .workersWithoutRegion({ page: viewOf(request).workersPage });
}

export function meta() {
  return [{ title: "Workers with no Region" }];
}

/**
 * The Workers no Policy for a Region reaches for want of a Region of their own,
 * though their Country or their Account there has one, each opening in Worker, where it's filled
 * in.
 */
export default function PoliciesNoRegion({ loaderData }: Route.ComponentProps) {
  const { workers, page, pages, total } = loaderData;
  const { pathname } = useLocation();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <BackToPolicies />
      <header>
        <h2 id="no-region" className="text-lg font-semibold">
          Workers with no Region
        </h2>
        <p className="text-sm text-muted-foreground">
          {total === 0
            ? "Every Worker a Policy for a Region could be for has a Region."
            : "Their Country, or their Account there, has a Policy for a Region, which can’t reach them until they have one: they have the rules for the whole Country. Open one in Worker to fill it in."}
        </p>
      </header>
      {total > 0 && (
        <ul aria-labelledby="no-region" className="max-w-4xl divide-y text-sm">
          {workers.map((worker) => (
            <li key={worker.id} className="py-2">
              {/* ADR 0013: Worker's own gate answers. */}
              <ShellLink
                app="worker"
                to={`/workers/${worker.id}`}
                className="font-medium underline"
              >
                {worker.name}
              </ShellLink>
              <WorkerPlace {...worker} />
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="max-w-4xl">
          <Pager
            label="Pages of Workers"
            page={page}
            pages={pages}
            href={(to) => `${pathname}?workers-page=${to}`}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
        </div>
      )}
    </div>
  );
}
