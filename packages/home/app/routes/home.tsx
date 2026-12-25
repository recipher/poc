import { getUser } from "@poc/auth/react-router.server";
import { AppHeader } from "@poc/chrome/components/app-header";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";

import { AdministratorHome } from "../components/administrator-home";
import { OwnsNothing } from "../components/owns-nothing";
import { Unavailable } from "../components/unavailable";
import { AppCards } from "../components/your-apps";
import { loadAdministratorHome } from "../lib/administrator-home.server";

import type { Route } from "./+types/home";

/**
 * The Apps that get a card on a non-Administrator's Home, in order. Holidays,
 * Access and Service get none: the sidebar covers them.
 */
const cardApps = ["worker", "account"] as const;

/**
 * What Home shows the request's User: an Administrator, the state of the
 * whole business; anyone else, a card for each of Worker and Account they can
 * see. One BatchCheck decides, and accepts FGA's lag (a newly gained card
 * shows on the next visit). When FGA doesn't answer, nothing but a retry,
 * never the error boundary.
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
    return { view: "unavailable" as const };
  }
  if (answers[cardApps.length]) {
    return {
      view: "administrator" as const,
      ...(await loadAdministratorHome(context)),
    };
  }
  return {
    view: "apps" as const,
    apps: cardApps.filter((_, i) => answers[i]),
    name: getUser(context).name,
  };
}

export function meta() {
  return [{ title: "Home" }];
}

/** Home: its App header, just "Home", then what the User sees below the line. */
export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Home" />
      <main className="flex flex-1 flex-col gap-6 p-6">
        <View data={loaderData} />
      </main>
    </div>
  );
}

function View({ data }: { data: Route.ComponentProps["loaderData"] }) {
  if (data.view === "unavailable") return <Unavailable />;
  if (data.view === "administrator") return <AdministratorHome {...data} />;
  if (data.apps.length === 0) return <OwnsNothing name={data.name} />;
  return <AppCards apps={data.apps} />;
}
