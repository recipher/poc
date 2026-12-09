import { cn } from "@poc/ui/lib/utils";
import { Outlet, useLocation } from "react-router";

export function meta() {
  return [{ title: "Legal Entities" }];
}

/**
 * The Legal Entities column beside the Legal Entity selected or the form
 * open, if any, as Account lays out its list. Narrow, it shows only one of
 * them: the list at `/entities`, the rest below it.
 */
export default function LegalEntities() {
  const { pathname } = useLocation();
  const selected = pathname.replace(/\/$/, "") !== "/entities";

  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="legal-entities-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="legal-entities-heading" className="text-2xl font-semibold">
            Legal Entities
          </h1>
        </header>
        <p className="text-sm text-muted-foreground">No legal entities.</p>
      </section>
      <section
        aria-label="Selected legal entity"
        className={cn("min-w-0 flex-1 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
