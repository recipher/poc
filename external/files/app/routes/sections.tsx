import {
  AppHeader,
  type SectionEntry,
  sectionsAt,
} from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { RealFilesWarning } from "../components/real-files-warning";
import { askFiles } from "../lib/files-data.server";
import { takesRealFiles } from "../lib/stage.server";

import type { Route } from "./+types/sections";

/** An Administrator's Sections. Anyone else has one, so none is shown. */
const administratorSections: SectionEntry[] = [
  { label: "Everything", path: "/" },
  { label: "Downloads", path: "/downloads" },
];

/**
 * Whether the User may send files, whether they're an Administrator, and
 * whether real files may be sent.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const [teams, administrator] = await askFiles(context, (files) =>
    Promise.all([files.listOperationsTeams(), files.isAdministrator()]),
  );
  return {
    sends: teams.length > 0,
    administrator,
    realFiles: takesRealFiles(),
  };
}

/**
 * Files' App header (ADR 0096) above every page, with Send files for an
 * Operations team member and an Administrator's Sections, and the warning
 * about real files off production.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { sends, administrator, realFiles } = loaderData;
  const { pathname, search } = useLocation();
  const { sections } = sectionsAt(administrator ? administratorSections : [], {
    pathname,
    search,
  });
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
        sections={sections}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        action={
          sends && pathname !== "/transfers/new" ? (
            <Button asChild>
              <Link to="/transfers/new">Send files</Link>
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
