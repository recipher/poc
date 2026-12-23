import {
  AppHeader,
  type SectionEntry,
  sectionsAt,
} from "@poc/chrome/components/app-header";
import { Link, Outlet, useLocation } from "react-router";

/** The Sections, in the App header's order, each at its path. */
const sections: SectionEntry[] = [
  { label: "Pay runs", path: "/pay-runs" },
  { label: "Pay groups", path: "/pay-groups" },
];

/**
 * Track's App header, "Track", above the Section's own pages (ADR 0096):
 * Pay runs and Pay groups, the same for every role, with no action.
 */
export default function Sections() {
  const { pathname, search } = useLocation();
  const { sections: header } = sectionsAt(sections, { pathname, search });
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Track"
        sections={header}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </div>
  );
}
