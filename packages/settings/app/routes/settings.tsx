import { AppHeader } from "@poc/chrome/components/app-header";
import { Link, Outlet, useLocation } from "react-router";

/**
 * Settings' Sections, each a child route at its own address, so a reload or
 * a shared link keeps the Section. Another Section is another child route
 * in `app/routes.ts` and another entry here.
 */
const sections = [
  { label: "My Information", path: "/info" },
  { label: "Password", path: "/password" },
  { label: "Notifications", path: "/notifications" },
];

/** Every Section's title: what the Shell header and tab show. */
export function meta() {
  return [{ title: "Settings" }];
}

/**
 * Settings' layout: its App header, "Settings" with its Sections, and the
 * current Section below the line.
 */
export default function Settings() {
  // A trailing slash reaches the same Section, so it's the same page.
  const path = useLocation().pathname.replace(/(.)\/+$/, "$1");

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Settings"
        sections={sections.map((section) => ({
          label: section.label,
          href: section.path,
          // A Section's own pages, such as an Email change's confirmation
          // under My Information, keep it marked.
          current: path === section.path || path.startsWith(`${section.path}/`),
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <main className="flex flex-1 flex-col gap-6 p-6">
        <Outlet />
      </main>
    </div>
  );
}
