import { AppHeader, sectionsAt } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { RealFilesWarning } from "../components/real-files-warning";
import { askFiles } from "../lib/files-data.server";
import {
  everythingPath,
  isFromEverything,
  isRecordPage,
  keptByEverything,
} from "../lib/everything";
import { newFileRequestPath } from "../lib/file-requests";
import { misdeliveriesPath } from "../lib/misdeliveries";
import type { PageContext } from "../lib/staff-pages";
import { takesRealFiles } from "../lib/stage.server";
import { newTransferPath } from "../lib/transfers";
import { sendToUsPath, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/sections";

/** Each Section, and what the User has to be to have it. */
const sections = [
  { label: "To do", path: "/", has: "staff" },
  {
    label: "Everything",
    path: everythingPath,
    has: "staff",
    keep: keptByEverything,
  },
  { label: "Misdeliveries", path: misdeliveriesPath, has: "administrator" },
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
 * when there's more than one, with what the User may start from the one the
 * page is, and the warning about real files off production. A record's page is
 * in the Section it was opened from, whose link goes back to it as it was.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { sends, counterparty, realFiles } = loaderData;
  const { pathname, search } = useLocation();
  const { sections: shown, current } = sectionsAt(
    sections.filter(({ has }) => loaderData[has]),
    { pathname: sectionPath({ pathname, search }), search },
  );
  // A record's page has what may be started from it.
  const actions = isRecordPage(pathname)
    ? []
    : actionsOf(current?.path, { sends, counterparty }).filter(
        ({ path }) => path !== pathname,
      );
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
        sections={shown}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          actions.length > 0 && (
            <div className="flex gap-2">
              {actions.map(({ label, path }, i) => (
                <Button
                  key={path}
                  variant={i < actions.length - 1 ? "outline" : undefined}
                  asChild
                >
                  <Link to={path}>{label}</Link>
                </Button>
              ))}
            </div>
          )
        }
      />
      {!realFiles && <RealFilesWarning />}
      <main className="p-6">
        <Outlet
          context={
            { administrator: loaderData.administrator } satisfies PageContext
          }
        />
      </main>
    </div>
  );
}

/** Where a page is, among the Sections. */
const sectionPath = ({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
}) =>
  isRecordPage(pathname)
    ? isFromEverything(search)
      ? everythingPath
      : "/"
    : pathname;

/** What someone may start from the Section at `path`, the main one last. */
function actionsOf(
  path: string | undefined,
  { sends, counterparty }: { sends: boolean; counterparty: boolean },
): { label: string; path: string }[] {
  if (path === yourFilesPath) {
    return counterparty ? [{ label: "Send files", path: sendToUsPath }] : [];
  }
  return sends && path !== undefined
    ? [
        { label: "Ask for files", path: newFileRequestPath },
        { label: "Send files", path: newTransferPath },
      ]
    : [];
}
