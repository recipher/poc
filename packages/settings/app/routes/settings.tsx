import { AppHeader } from "@poc/chrome/components/app-header";
import { useSections } from "@poc/chrome/use-sections";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import { Link, Outlet } from "react-router";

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
  const { sections: shown, loading } = useSections(sections, ({ pathname }) =>
    pathname.replace(/(.)\/+$/, "$1"),
  );

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Settings"
        sections={shown}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <main className="flex flex-1 flex-col p-6">
        <WhileLoading loading={loading !== undefined} label={loading}>
          <Outlet />
        </WhileLoading>
      </main>
    </div>
  );
}
