import { Alert, AlertDescription } from "@poc/ui/components/alert";
import type { ReactNode } from "react";

/** Plain information about the page it opens with, such as why it's read-only. */
export const PageNote = ({ children }: { children: ReactNode }) => (
  <Alert role="note">
    <AlertDescription>
      <p>{children}</p>
    </AlertDescription>
  </Alert>
);
