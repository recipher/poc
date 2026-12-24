import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";
import { OccasionPolicyPrototype } from "../app/components/occasion-policy-prototype/prototype";
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <div className="p-6">
        <OccasionPolicyPrototype />
      </div>
    ),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
