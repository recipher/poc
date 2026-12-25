import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";

import { AppHeader } from "@poc/chrome/components/app-header";
import { IsolatedLayout } from "@poc/chrome/components/isolated-layout";
import "@poc/ui/globals.css";

import { HomePrototype } from "../app/components/home-prototype/prototype";

function PrototypeFrame() {
  return (
    <IsolatedLayout
      slug="home"
      sidebarOpen={true}
      user={{ name: "Alex Morgan", email: "alex@acme.example" }}
      visibleApps={[
        "home",
        "worker",
        "account",
        "entities",
        "time",
        "track",
        "holidays",
        "inbox",
      ]}
    >
      <div className="flex min-h-svh flex-col">
        <AppHeader label="Home" />
        <main className="flex flex-1 flex-col gap-6 p-6">
          <HomePrototype />
        </main>
      </div>
    </IsolatedLayout>
  );
}

const router = createBrowserRouter([
  {
    path: "*",
    element: <PrototypeFrame />,
  },
]);

createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
