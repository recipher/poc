import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";
import { WorkerYearPrototype } from "../app/components/worker-year-prototype/prototype";
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <div className="p-6">
        <WorkerYearPrototype />
      </div>
    ),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
