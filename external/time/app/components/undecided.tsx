import { Alert, AlertDescription } from "@poc/ui/components/alert";

/** Which of several requests sent together couldn’t be decided, and why. */
export const Undecided = ({ lines }: { lines: readonly string[] }) =>
  lines.length > 0 && (
    <Alert tone="critical">
      <AlertDescription className="flex flex-col gap-1">
        {lines.map((line, index) => (
          <span key={index}>{line}</span>
        ))}
      </AlertDescription>
    </Alert>
  );
