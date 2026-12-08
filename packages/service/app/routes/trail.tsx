import { getUser } from "@poc/auth/react-router.server";
import { canUse, findApp } from "@poc/chrome/apps";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { data } from "react-router";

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
  return {
    sid: params.sid,
    pageViews: await context.get(serviceDataContext).trail(params.sid),
  };
}

/** When a Page view happened, by the browser's clock, in UTC. */
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

/**
 * A Session's Trail (ADR 0037), by its `sid`: every Page view the Shell
 * recorded in it, in time order, each with its App, how the User got there,
 * its title and its Location.
 */
export default function Trail({ loaderData }: Route.ComponentProps) {
  const { sid, pageViews } = loaderData;
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Trail</h1>
        <p className="text-sm text-muted-foreground">
          Session <code>{sid}</code>
        </p>
      </header>
      {pageViews.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No Page views in this Session.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time (UTC)</TableHead>
              <TableHead>App</TableHead>
              <TableHead>Via</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Location</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageViews.map((view) => (
              <TableRow key={view.id}>
                <TableCell>{timeFormat.format(view.time)}</TableCell>
                <TableCell>{findApp(view.app)?.label ?? view.app}</TableCell>
                <TableCell>{view.via}</TableCell>
                <TableCell>{view.title}</TableCell>
                <TableCell className="font-mono text-xs">
                  {view.location}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
