import { CubeIcon } from "@heroicons/react/20/solid";

/** Placeholder until there's a real logo. */
export function Logo() {
  return (
    <span
      aria-hidden
      className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground"
    >
      <CubeIcon className="size-4" />
    </span>
  );
}
