import { type AppSection, AppHeader } from "@poc/chrome/components/app-header";
import type { ReactNode } from "react";
import { Link, useOutletContext } from "react-router";

export interface SectionsOutlet {
  sections: AppSection[];
}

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

export function TimePage({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  return (
    <>
      <TimeHeader />
      <main className={className}>{children}</main>
    </>
  );
}
