import { TryAgain } from "./try-again";

export function Unavailable({ what }: { what: string }) {
  return (
    <div role="alert" className="flex items-center gap-4">
      <p className="text-sm text-muted-foreground">
        Home couldn’t check {what}. Try again in a moment.
      </p>
      <TryAgain />
    </div>
  );
}
