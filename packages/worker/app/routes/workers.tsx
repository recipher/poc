import { cn } from "@poc/ui/lib/utils";
import { Flag } from "@poc/ui/components/flag";
import { SearchInput } from "@poc/ui/components/search-input";
import { NavLink, Outlet, useLocation, useParams } from "react-router";

import { StatusBadge } from "../components/status-badge";
import { workerDataContext } from "../data/workers.server";
import { queryOf, useSearch } from "../lib/search";

import type { Route } from "./+types/workers";

export async function loader({ request, context }: Route.LoaderArgs) {
  const query = queryOf(request);
  return {
    query,
    workers: await context.get(workerDataContext).searchWorkers(query),
  };
}

export function meta() {
  return [{ title: "Workers" }];
}

/**
 * The list of workers beside the one selected, if any. Narrow, it shows only
 * one of them: the list at `/`, the worker at `/workers/:id`.
 */
export default function Workers({ loaderData }: Route.ComponentProps) {
  const { query, workers } = loaderData;
  const selected = Boolean(useParams().id);
  const { search } = useLocation();
  const onSearch = useSearch();

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="workers-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <h1 id="workers-heading" className="text-2xl font-semibold">
          Workers
        </h1>
        <SearchInput
          label="Search workers"
          placeholder="Name or role"
          value={query}
          onSearch={onSearch}
        />
        {workers.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {workers.map((worker) => (
              <li key={worker.id}>
                <NavLink
                  to={{ pathname: `/workers/${worker.id}`, search }}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted",
                      isActive && "bg-muted",
                    )
                  }
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <Flag
                      country={worker.country}
                      className="h-4 w-auto shrink-0"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">{worker.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {worker.role}
                      </span>
                    </span>
                  </span>
                  <StatusBadge status={worker.status} />
                </NavLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No workers match ‘{query}’.
          </p>
        )}
      </section>
      <section
        aria-label="Selected worker"
        className={cn("min-w-0 flex-1 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
