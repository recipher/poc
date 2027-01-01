import { WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import type { AppSlug } from "@poc/chrome/apps";
import { Badge } from "@poc/ui/components/badge";

export function MaintenanceBadge({
  app,
  apps,
}: {
  app: AppSlug;
  apps: readonly AppSlug[];
}) {
  if (!apps.includes(app)) return null;
  return (
    <Badge tone="warning">
      <WrenchScrewdriverIcon aria-hidden data-icon="inline-start" />
      Under Maintenance
    </Badge>
  );
}
