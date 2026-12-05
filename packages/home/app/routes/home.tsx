import { ShellLink } from "@poc/frame/react-router";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@poc/ui/components/card";
import { Fragment } from "react";

import { dashboardDataContext } from "../data/dashboard.server";

import type { Route } from "./+types/home";

export function loader({ context }: Route.LoaderArgs) {
  return context.get(dashboardDataContext).getDashboard();
}

export function meta() {
  return [{ title: "Home" }];
}

/**
 * The App whose list is behind a figure, by the figure's label: its whole
 * card links there. Jobs and Revenue have no list yet.
 */
const lists: Partial<Record<string, string>> = {
  "Active workers": "worker",
  "Open accounts": "account",
};

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

/**
 * `Wed 09:42`. Fixed to one locale and time zone, so the server and the
 * browser render the same text.
 */
function formatTime(at: Date) {
  return timeFormat.format(at);
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { stats, activity, week } = loaderData;
  const busiest = Math.max(...week.map((day) => day.jobs));

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Home</h1>

      <section
        aria-label="Key figures"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {stats.map((stat) => {
          const card = (
            <Card
              size="sm"
              className="h-full transition-colors group-hover/link:bg-muted/50"
            >
              <CardHeader>
                <CardDescription>{stat.label}</CardDescription>
                <CardTitle className="text-2xl">{stat.value}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {stat.change}
              </CardContent>
            </Card>
          );
          const list = lists[stat.label];
          return list ? (
            <ShellLink
              key={stat.label}
              app={list}
              to="/"
              className="group/link rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {card}
            </ShellLink>
          ) : (
            <Fragment key={stat.label}>{card}</Fragment>
          );
        })}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Recent activity</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-3">
              {activity.map((item) => (
                <li key={item.id} className="flex gap-3 text-sm">
                  <time
                    dateTime={item.at.toISOString()}
                    className="w-20 shrink-0 text-muted-foreground"
                  >
                    {formatTime(item.at)}
                  </time>
                  <span>{item.text}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>This week</h2>
            </CardTitle>
            <CardDescription>Jobs completed each day</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex h-40 items-end gap-2">
              {week.map((day) => (
                <li
                  key={day.day}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <span className="text-xs text-muted-foreground">
                    {day.jobs}
                  </span>
                  <span
                    aria-hidden
                    className="w-full rounded-t-sm bg-primary"
                    style={{ height: `${(day.jobs / busiest) * 100}%` }}
                  />
                  <span className="text-xs">{day.day}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
