import { AppHeader } from "@poc/chrome/components/app-header";
import { useOutletContext } from "react-router";

import { AdministratorHome } from "../components/administrator-home";
import { SectionsHome } from "../components/sections-home";
import { Unavailable } from "../components/unavailable";
import { loadAdministratorHome } from "../lib/administrator-home.server";
import { accountAskedFor, homeOf } from "../lib/home-of.server";
import { loadSectionsHome } from "../lib/sections-home.server";

import type { Route } from "./+types/home";
import type { Answers } from "./answers";

/**
 * What Home shows the request's User: an Administrator, the state of the
 * whole business; anyone else, the Accounts they manage or cover, narrowed to
 * `?account=` when it's one of them, the Workers their HR teams cover, and
 * their own Worker. One BatchCheck decides which. When FGA doesn't answer it, nothing but a retry, never the
 * error boundary; when it answers that but not a section's lists, that
 * section alone fails. What other Apps answer is its parent route's.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const home = await homeOf(context, accountAskedFor(request));
  switch (home.view) {
    case "unavailable":
      return home;
    case "administrator":
      return { view: home.view, ...(await loadAdministratorHome(context)) };
    case "sections":
      return {
        view: home.view,
        ...(await loadSectionsHome(context, home)),
      };
  }
}

export function meta() {
  return [{ title: "Home" }];
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Home" />
      <main
        tabIndex={-1}
        className="flex flex-1 flex-col gap-6 p-6 outline-none"
      >
        <View data={loaderData} />
      </main>
    </div>
  );
}

function View({ data }: { data: Route.ComponentProps["loaderData"] }) {
  const { draftSchedules, files, time } = useOutletContext<Answers>();
  if (data.view === "unavailable") {
    return <Unavailable what="your overview" part={false} />;
  }
  if (data.view === "administrator") {
    return (
      <AdministratorHome
        {...data}
        draftSchedules={draftSchedules}
        files={files}
      />
    );
  }
  return <SectionsHome {...data} time={time} files={files} />;
}
