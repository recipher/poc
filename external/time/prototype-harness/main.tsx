import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";
import { ArrivalPolicyPrototype } from "../app/components/arrival-policy-prototype/prototype";
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <div className="p-6">
        <ArrivalPolicyPrototype />
      </div>
    ),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
