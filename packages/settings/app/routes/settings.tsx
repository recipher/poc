import { AppHeader, sectionsAt } from "@poc/chrome/components/app-header";
import { Link, Outlet, useLocation } from "react-router";

const sections = [
  { label: "My Information", path: "/info" },
  { label: "Password", path: "/password" },
  { label: "Notifications", path: "/notifications" },
  { label: "Connections", path: "/connections" },
];

export function meta() {
  return [{ title: "Settings" }];
}

export default function Settings() {
  const pathname = useLocation().pathname.replace(/(.)\/+$/, "$1");
  const { sections: shown } = sectionsAt(sections, { pathname, search: "" });

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Settings"
        sections={shown}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <main className="flex flex-1 flex-col gap-6 p-6">
        <Outlet />
      </main>
    </div>
  );
}
