// The stand-in Time's one page (`unsaved.ts`), run in the browser: a note
// kept only in memory, which it warns the Shell of losing (`poc:leave-warning`)
// while there's anything in it, by `@poc/frame`'s hook as an App calls it.

import {
  type FrameRootData,
  useShellLeaveWarning,
  useShellReport,
} from "@poc/frame/react-router";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

function Unsaved() {
  const [note, setNote] = useState("");
  const [described, setDescribed] = useState(true);
  useShellReport();
  useShellLeaveWarning(
    note !== "",
    described ? "Your note will be lost." : undefined,
  );

  return (
    <main>
      <h1>Unsaved note</h1>
      <label>
        Note
        <input
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
      </label>
      <label>
        {/* eslint-disable-next-line poc/no-raw-checkbox -- A bare stand-in page, without @poc/ui or its styles. */}
        <input
          type="checkbox"
          checked={described}
          onChange={(event) => setDescribed(event.currentTarget.checked)}
        />
        Say what would be lost
      </label>
    </main>
  );
}

const { shellOrigin } = document.documentElement.dataset;

const router = createBrowserRouter(
  [{ id: "root", path: "*", loader: () => null, Component: Unsaved }],
  { hydrationData: { loaderData: { root: { shellOrigin } as FrameRootData } } },
);

createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
