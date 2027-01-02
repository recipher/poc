import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import type { ReactNode } from "react";

/** Why a form's save was refused, where that's about none of its fields. */
export const Problem = ({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) =>
  children && (
    <Alert tone="critical">
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
