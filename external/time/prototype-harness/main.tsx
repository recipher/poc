// PROTOTYPE, throwaway (#1441): Time's Policies Section with nothing behind it.
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "@poc/ui/globals.css";
import {
  BrowseTemplatesPrototype,
  PrototypeFrame,
} from "../app/components/browse-templates-prototype/prototype";

const router = createBrowserRouter([
  {
    element: <PrototypeFrame />,
    children: [{ path: "*", element: <BrowseTemplatesPrototype /> }],
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
