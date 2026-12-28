import type { AppPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";

import { useAdministrator } from "../lib/staff-pages";

/**
 * The name of a record another App keeps, opening it there for an
 * Administrator alone: nobody else may be able to see it.
 */
export function OtherAppLink({ page, name }: { page: AppPage; name: string }) {
  return useAdministrator() ? (
    <ShellLink {...page} className="underline underline-offset-4">
      {name}
    </ShellLink>
  ) : (
    name
  );
}
