import { AppHeader, sectionsAt } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { RealFilesWarning } from "../components/real-files-warning";
import { askFiles } from "../lib/files-data.server";
import { fileRequestsPath, newFileRequestPath } from "../lib/file-requests";
import { takesRealFiles } from "../lib/stage.server";
import { sendToUsPath, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/sections";

/** Each Section, and what the User has to be to have it. */
const sections = [
  { label: "Everything", path: "/", has: "staff" },
  { label: "File requests", path: fileRequestsPath, has: "staff" },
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
 * when there's more than one, with Send files as the side whose page it is, or
 * Ask for files among the File requests, and the warning about real files off
 * production.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { sends, counterparty, realFiles } = loaderData;
  const { pathname, search } = useLocation();
  const { sections: shown, current } = sectionsAt(
    sections.filter(({ has }) => loaderData[has]),
    { pathname, search },
  );
  const action = actionOf(current?.path, { sends, counterparty });
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
        sections={shown}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          action && pathname !== action.path ? (
            <Button asChild>
              <Link to={action.path}>{action.label}</Link>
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

/** What someone may start from the Section at `path`, if anything. */
function actionOf(
  path: string | undefined,
  { sends, counterparty }: { sends: boolean; counterparty: boolean },
): { label: string; path: string } | undefined {
  if (path === yourFilesPath) {
    return counterparty
      ? { label: "Send files", path: sendToUsPath }
      : undefined;
  }
  if (!sends) return undefined;
  return path === fileRequestsPath
    ? { label: "Ask for files", path: newFileRequestPath }
    : { label: "Send files", path: "/transfers/new" };
}
