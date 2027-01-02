import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";

import {
  type CountryTemplate,
  gradeNames,
} from "../lib/country-templates/template";

export function GradeBadge({ grade }: Pick<CountryTemplate, "grade">) {
  const fits = grade === "fits";
  const Icon = fits ? CheckCircleIcon : ExclamationTriangleIcon;
  return (
    <Badge tone={fits ? "success" : "warning"}>
      <Icon aria-hidden />
      {gradeNames[grade]}
    </Badge>
  );
}
