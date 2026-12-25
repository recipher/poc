import { getUser } from "@poc/auth/react-router.server";
import { AppHeader } from "@poc/chrome/components/app-header";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";

import { AdministratorHome } from "../components/administrator-home";
import { SectionsHome } from "../components/sections-home";
import { Unavailable } from "../components/unavailable";
import { dashboardDataContext } from "../data/dashboard.server";
import { askHats, type Hats } from "../data/sections.server";
import { loadAdministratorHome } from "../lib/administrator-home.server";

import type { Route } from "./+types/home";

/**
 * What Home shows the request's User: an Administrator, the state of the
 * whole business; anyone else, the Accounts they manage, narrowed to
 * `?account=` when it's one of them, and their own Worker. One BatchCheck
 * decides which. When FGA doesn't answer it, nothing but a retry, never the
 * error boundary; when it answers that but not a section's lists, that
 * section alone fails.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const asker = context.get(fgaContext);
  let hats: Hats;
  try {
    hats = await askHats(asker);
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    return { view: "unavailable" as const };
  }
  if (hats.administrator) {
    return {
      view: "administrator" as const,
      ...(await loadAdministratorHome(context)),
    };
  }
  const account = new URL(request.url).searchParams.get("account");
  return {
    view: "sections" as const,
    name: getUser(context).name,
    sections: await context
      .get(dashboardDataContext)
      .getSections(asker, hats, account),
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
  if (data.view === "unavailable") {
    return <Unavailable what="which Apps you can use" />;
  }
  if (data.view === "administrator") return <AdministratorHome {...data} />;
  return <SectionsHome name={data.name} sections={data.sections} />;
}
