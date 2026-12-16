// PROTOTYPE (#847), throwaway: a stand-in Worker's page in Team, its
// Working pattern tab open, with a made-up Worker.
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";

import { WorkingPatternTab } from "../app/components/working-pattern.prototype";

function Page() {
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <RecordHeader
        title="Maya Lindqvist"
        summary="Site engineer · Acme Construction"
        details={[
          { label: "Country", value: "United Kingdom" },
          { label: "Started", value: "2 Sept 2024" },
        ]}
        back={
          <span className="-ml-2 inline-flex size-9 items-center justify-center">
            <ArrowLeftIcon aria-hidden className="size-5" />
          </span>
        }
      />
      <TabBar
        label="Worker"
        tabs={[
          { label: "Time off", href: "#", current: false },
          { label: "Timesheet", href: "#", current: false },
          { label: "Working pattern", href: "#", current: true },
        ]}
        renderLink={({ href, ...props }) => <a href={href} {...props} />}
      />
      <WorkingPatternTab
        name="Maya Lindqvist"
        start="2024-09-02"
        archived={false}
      />
    </main>
  );
}

const router = createBrowserRouter([{ path: "*", element: <Page /> }]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
