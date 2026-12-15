import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";
import { ArrivalLeavePrototype } from "../app/components/arrival-leave-prototype/prototype";
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <div className="p-6">
        <ArrivalLeavePrototype />
      </div>
    ),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
