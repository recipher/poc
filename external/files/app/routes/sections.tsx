import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { RealFilesWarning } from "../components/real-files-warning";
import { askFiles } from "../lib/files-data.server";
import { takesRealFiles } from "../lib/stage.server";

import type { Route } from "./+types/sections";

/** Whether the User may send files, and whether real ones may be. */
export async function loader({ context }: Route.LoaderArgs) {
  const legalEntities = await askFiles(context, (files) =>
    files.listLegalEntities(),
  );
  return { sends: legalEntities.length > 0, realFiles: takesRealFiles() };
}

/**
 * Files' App header (ADR 0096) above every page, with Send files for an
 * Operations team member, and the warning about real files off production.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { sends, realFiles } = loaderData;
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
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
