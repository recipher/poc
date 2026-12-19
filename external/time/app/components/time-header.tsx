import { type AppSection, AppHeader } from "@poc/chrome/components/app-header";
import type { ReactNode } from "react";
import { Link, useOutletContext } from "react-router";

/** What the Sections' layout hands each Section's page: the Sections the User has. */
export interface SectionsOutlet {
  sections: AppSection[];
}

/**
 * Time's App header, which each Section's page opens with: "Time", its
 * Sections (only those the User has, and none for a User with one) and the
 * page's `action`, if any.
 */
export function TimeHeader({ action }: { action?: ReactNode }) {
  const { sections } = useOutletContext<SectionsOutlet>();
  return (
    <AppHeader
      label="Time"
      sections={sections}
      renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      action={action}
    />
  );
}
