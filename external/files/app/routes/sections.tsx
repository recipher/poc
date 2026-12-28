import { AppHeader, sectionsAt } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { RealFilesWarning } from "../components/real-files-warning";
import { askFiles } from "../lib/files-data.server";
import { takesRealFiles } from "../lib/stage.server";
import { sendToUsPath, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/sections";

/** Each Section, and what the User has to be to have it. */
const sections = [
  { label: "Everything", path: "/", has: "staff" },
  { label: "Downloads", path: "/downloads", has: "administrator" },
  { label: "Your files", path: yourFilesPath, has: "counterparty" },
] as const;

/**
 * Which of the two sides the User is on, whether they're an Administrator,
 * whether they may send as our staff, and whether real files may be sent.
 */
export function loader({ context }: Route.LoaderArgs) {
  return askFiles(context, async (files) => {
    const [staff, administrator, teams, own] = await Promise.all([
      files.isStaff(),
      files.isAdministrator(),
      files.listOperationsTeams(),
      files.listOwnCounterparties(),
    ]);
    return {
      staff,
      administrator,
      sends: teams.length > 0,
      counterparty: own.length > 0,
      realFiles: takesRealFiles(),
    };
  });
}

/**
 * Files' App header (ADR 0096) above every page: the Sections the User has,
 * when there's more than one, with Send files as the side whose page it is,
 * and the warning about real files off production.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { sends, counterparty, realFiles } = loaderData;
  const { pathname, search } = useLocation();
  const { sections: shown, current } = sectionsAt(
    sections.filter(({ has }) => loaderData[has]),
    { pathname, search },
  );
  const sendPath =
    current?.path === yourFilesPath
      ? counterparty && sendToUsPath
      : sends && "/transfers/new";
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
        sections={shown}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          sendPath && pathname !== sendPath ? (
            <Button asChild>
              <Link to={sendPath}>Send files</Link>
            </Button>
          ) : undefined
        }
      />
      {!realFiles && <RealFilesWarning />}
      <main className="p-6">
        <Outlet />
      </main>
    </div>
  );
}
