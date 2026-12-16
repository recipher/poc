/**
 * PROTOTYPE, throwaway: a Worker's Working pattern tab in Team,
 * `/team/:workerId/working-pattern?variant=A|B|C`. The Worker comes from the
 * page's own loader; everything else is in memory. See
 * `app/components/working-pattern.prototype.tsx`.
 */
import { useRouteLoaderData } from "react-router";

import { WorkingPatternTab } from "../components/working-pattern.prototype";

import type { loader } from "./team-worker";

export default function WorkingPatternPrototype() {
  const { worker } = useRouteLoaderData<typeof loader>("routes/team-worker")!;
  return (
    <WorkingPatternTab
      name={worker.name}
      start={String(worker.startDate).slice(0, 10)}
      archived={!!worker.archived}
    />
  );
}
