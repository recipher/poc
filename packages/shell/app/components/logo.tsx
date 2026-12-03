import { BoxIcon } from "lucide-react";

/** Placeholder until there's a real logo. */
export function Logo() {
  return (
    <span
      aria-hidden
      className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground"
    >
      <BoxIcon className="size-4" />
    </span>
  );
}
