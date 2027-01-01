import { Skeleton } from "@poc/ui/components/skeleton";

/** In place of a part of a User's page until it first loads. */
export function GreyLines() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-72 max-w-full" />
      <Skeleton className="h-24 w-full max-w-xl" />
    </div>
  );
}
