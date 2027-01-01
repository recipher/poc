import { Button } from "@poc/ui/components/button";
import { Spinner } from "@poc/ui/components/spinner";

export function Sizes() {
  return (
    <div className="flex items-center gap-3">
      <Spinner className="size-4" />
      <Spinner />
      <Spinner className="size-8" />
    </div>
  );
}

export function InAButton() {
  return (
    <Button disabled>
      <Spinner className="size-4" />
      Saving…
    </Button>
  );
}
