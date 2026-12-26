import { WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import type { AppSlug } from "@poc/chrome/apps";
import { Badge } from "@poc/ui/components/badge";

/**
 * Marks what `app` owns while it's among `apps`, those under Maintenance:
 * Home's Copies still show it, as it was when the App shut.
 */
export function MaintenanceBadge({
  app,
  apps,
}: {
  app: AppSlug;
  apps: readonly AppSlug[];
}) {
  if (!apps.includes(app)) return null;
  return (
    <Badge
      variant="outline"
      className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
    >
      <WrenchScrewdriverIcon aria-hidden data-icon="inline-start" />
      Under maintenance
    </Badge>
  );
}
