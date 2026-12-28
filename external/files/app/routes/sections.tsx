import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Link, Outlet, useLocation } from "react-router";

import { RealFilesWarning } from "../components/real-files-warning";
import { askFiles } from "../lib/files-data.server";
import { takesRealFiles } from "../lib/stage.server";
import { sendToUsPath, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/sections";

/**
 * Which of the two sides the User is on, whether they may send as our staff,
 * and whether real files may be sent.
 */
export function loader({ context }: Route.LoaderArgs) {
  return askFiles(context, async (files) => ({
    staff: await files.isStaff(),
    sends: (await files.listOperationsTeams()).length > 0,
    counterparty: (await files.listOwnCounterparties()).length > 0,
    realFiles: takesRealFiles(),
  }));
}

/**
 * Files' App header (ADR 0096) above every page, with Send files as the side
 * whose page it is, and the warning about real files off production. Someone
 * on both sides has a Section for each.
 */
export default function Sections({ loaderData }: Route.ComponentProps) {
  const { staff, sends, counterparty, realFiles } = loaderData;
  const { pathname } = useLocation();
  const theirs =
    pathname === yourFilesPath || pathname.startsWith(`${yourFilesPath}/`);
  const sendPath = theirs
    ? counterparty && sendToUsPath
    : sends && "/transfers/new";
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Files"
        sections={
          staff && counterparty
            ? [
                { label: "Transfers", href: "/", current: !theirs },
                { label: "Your files", href: yourFilesPath, current: theirs },
              ]
            : []
        }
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
