import { Link, redirect } from "react-router";

import { TimeHeader } from "../components/time-header";
import { WorkingPatterns } from "../components/working-patterns";
import { timeDataContext } from "../data/workers.server";
import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";
import { workingPatternTabOf } from "../lib/working-pattern-tab.server";

import type { Route } from "./+types/my-working-pattern";

/**
 * The User's own Worker's Working patterns, at
 * `/my-time-off/working-pattern`, as Team's tab shows them, for them to see
 * and never change. A User who owns no Worker goes to `/`, as from My time
 * off.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const { myTime } = await sectionsOf(context);
  if (!myTime) throw redirect("/");
  const worker = await context.get(timeDataContext).findWorker(myTime);
  if (!worker) throw redirect("/");
  return { worker, ...(await workingPatternTabOf(context, myTime)) };
}

export function meta() {
  return [{ title: "My Working pattern" }];
}

/** The Worker's own Working patterns, read-only, back to My time off. */
export default function MyWorkingPattern({ loaderData }: Route.ComponentProps) {
  const { worker, patterns, workingWeek, standardDay, today } = loaderData;
  return (
    <>
      <TimeHeader />
      <main className="flex flex-1 flex-col gap-6 p-6">
        <header className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">My Working pattern</h2>
          <Link
            to={sectionPaths.myTime}
            className="text-sm text-muted-foreground underline"
          >
            Back to My time off
          </Link>
        </header>
        <WorkingPatterns
          name={worker.name}
          patterns={patterns}
          workingWeek={workingWeek}
          standardDay={standardDay}
          startDate={String(worker.startDate).slice(0, 10)}
          today={today}
          writable={false}
          readOnlyNote={
            <p className="rounded-md border bg-muted/40 p-3 text-sm">
              Your Approver sets it: ask them to change it.
            </p>
          }
        />
      </main>
    </>
  );
}
