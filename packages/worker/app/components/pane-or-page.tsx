import { useOneRecord } from "@poc/ui/react-router";
import type { ReactNode } from "react";

import { BackToWorkers } from "./back-to-workers";

/**
 * What a Worker's route shows beside the list. A User who sees one Worker has no
 * list, so there it's a full page, with the `<main>` and way back that it needs.
 */
export function PaneOrPage({ children }: { children: ReactNode }) {
  return useOneRecord() ? (
    <main className="flex flex-col gap-4 p-6">
      <BackToWorkers />
      {children}
    </main>
  ) : (
    children
  );
}
