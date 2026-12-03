import { Link } from "react-router";

import type { Route } from "./+types/job";

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Job ${params.id}` }];
}

/** A placeholder second page, so navigating inside the worker can be tried. */
export default function Job({ params }: Route.ComponentProps) {
  return (
    <main className="flex min-h-svh flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-semibold">Job {params.id}</h1>
      <Link to="/" className="underline">
        All jobs
      </Link>
      <section id="notes" className="mt-[150vh]">
        <h2 className="text-lg font-semibold">Notes</h2>
      </section>
    </main>
  );
}
