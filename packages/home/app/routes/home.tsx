import { getUser } from "@poc/auth/react-router.server";
import { AppHeader } from "@poc/chrome/components/app-header";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { ShellLink } from "@poc/frame/react-router";
import { useNudges } from "@poc/nudge/react-router";
import { Alert, AlertAction, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@poc/ui/components/card";
import { Fragment } from "react";
import { useRevalidator, useSearchParams } from "react-router";

import { HomePrototype } from "../components/home-prototype/prototype";
import { dashboardDataContext } from "../data/dashboard.server";

import type { Route } from "./+types/home";

/**
 * The Apps that get a card on a non-Administrator's Home, in order. Holidays,
 * Access and Service get none: the sidebar covers them.
 */
const cardApps = ["worker", "account"] as const;
type CardApp = (typeof cardApps)[number];

/**
 * What Home shows the request's User: an Administrator, today's dashboard;
 * anyone else, a card for each of Worker and Account they can see, from one
 * BatchCheck that accepts FGA's lag (a newly gained card shows on the next
 * visit). When FGA doesn't answer, no cards and a retry, never the error
 * boundary. No ListObjects, no cache.
 */
export async function loader({ context }: Route.LoaderArgs) {
  let answers: boolean[];
  try {
    answers = await context.get(fgaContext).checkEach([
      ...cardApps.map((app) => ({
        object: `app:${app}`,
        relation: "can_view",
      })),
      { object: "platform:poc", relation: "administrator" },
    ]);
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    return { view: "apps" as const, apps: [], unavailable: true };
  }
  if (answers[cardApps.length]) {
    return {
      view: "dashboard" as const,
      ...(await context.get(dashboardDataContext).getDashboard()),
    };
  }
  return {
    view: "apps" as const,
    apps: cardApps.filter((_, i) => answers[i]),
    unavailable: false,
    name: getUser(context).name,
  };
}

export function meta() {
  return [{ title: "Home" }];
}

/** Home: its App header, just "Home", then what the User sees below the line. */
export default function Home({ loaderData }: Route.ComponentProps) {
  const [searchParams] = useSearchParams();
  const showPrototype = import.meta.env.DEV && searchParams.has("variant");

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Home" />
      <main className="flex flex-1 flex-col gap-6 p-6">
        {showPrototype ? (
          <HomePrototype />
        ) : loaderData.view === "dashboard" ? (
          <Dashboard stats={loaderData.stats} week={loaderData.week} />
        ) : loaderData.unavailable ? (
          <Unavailable />
        ) : loaderData.apps.length > 0 ? (
          <AppCards apps={loaderData.apps} />
        ) : (
          <OwnsNothing name={loaderData.name} />
        )}
      </main>
    </div>
  );
}

/** What each App's card on a non-Administrator's Home says. */
const cards: Record<CardApp, { title: string; description: string }> = {
  worker: { title: "Workers", description: "See the Workers you can view." },
  account: {
    title: "Accounts",
    description: "See the Accounts you can view.",
  },
};

/** A card for each App the User can see, the whole card linking to its `/`. */
function AppCards({ apps }: { apps: readonly CardApp[] }) {
  return (
    <section aria-label="Your Apps" className="grid gap-4 sm:grid-cols-2">
      {apps.map((app) => (
        <ShellLink
          key={app}
          app={app}
          to="/"
          className="group/link rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Card className="h-full transition-colors group-hover/link:bg-muted/50">
            <CardHeader>
              <CardTitle>
                <h2>{cards[app].title}</h2>
              </CardTitle>
              <CardDescription>{cards[app].description}</CardDescription>
            </CardHeader>
          </Card>
        </ShellLink>
      ))}
    </section>
  );
}

/** For a User who owns nothing: there's nothing they can create. */
function OwnsNothing({ name }: { name: string | undefined }) {
  return (
    <section className="flex flex-col gap-1">
      <p className="text-lg">{name ? `Hello, ${name}.` : "Hello."}</p>
      <p className="text-muted-foreground">
        You don’t own any Workers or Accounts yet.
      </p>
    </section>
  );
}

/** While FGA doesn't answer: no cards, which fails closed, and a retry. */
function Unavailable() {
  const revalidator = useRevalidator();
  return (
    <Alert>
      <AlertDescription>
        Home couldn’t check which Apps you can use. Try again in a moment.
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="outline"
          disabled={revalidator.state === "loading"}
          onClick={() => void revalidator.revalidate()}
        >
          Try again
        </Button>
      </AlertAction>
    </Alert>
  );
}

/**
 * The App whose list is behind a figure, by the figure's label: its whole
 * card links there. Jobs and Revenue have no list yet.
 */
const lists: Partial<Record<string, string>> = {
  "Active workers": "worker",
  "Open accounts": "account",
};

/** An Administrator's Home: the business-wide figures and the week's chart. */
function Dashboard({
  stats,
  week,
}: Pick<
  Extract<Route.ComponentProps["loaderData"], { view: "dashboard" }>,
  "stats" | "week"
>) {
  const busiest = Math.max(...week.map((day) => day.jobs));
  // Active workers and Open accounts change without a reload, once Home's
  // Copies have the change.
  useNudges({ kinds: ["worker", "account"] });

  return (
    <>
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
                {stat.detail}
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
    </>
  );
}
