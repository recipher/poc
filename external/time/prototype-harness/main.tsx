import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";
import { OccasionWorkerPrototype } from "../app/components/occasion-worker-prototype/prototype";
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <div className="p-6">
        <OccasionWorkerPrototype />
      </div>
    ),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
