import {
  AppHeader,
  type SectionEntry,
} from "@poc/chrome/components/app-header";
import { useSections } from "@poc/chrome/use-sections";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import { Link, Outlet } from "react-router";

const sections: SectionEntry[] = [
  { label: "Pay runs", path: "/pay-runs" },
  { label: "Pay groups", path: "/pay-groups" },
];

/**
 * Track's App header, "Track", above the Section's own pages (ADR 0096):
 * Pay runs and Pay groups, the same for every role, with no action.
 */
export default function Sections() {
  const { sections: header, loading } = useSections(sections);
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Track"
        sections={header}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <WhileLoading
        loading={loading !== undefined}
        label={loading}
        className="flex flex-1 flex-col"
      >
        <Outlet />
      </WhileLoading>
    </div>
  );
}
