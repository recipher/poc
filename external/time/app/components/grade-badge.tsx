import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/16/solid";
import { cn } from "@poc/ui/lib/utils";

import type { CountryTemplate } from "../lib/country-templates/template";

/** Each grade's name, as the table and its filter give it. */
export const gradeNames = {
  fits: "Fits",
  workaround: "Workaround",
} as const satisfies Record<CountryTemplate["grade"], string>;

/** How well a template holds its law. */
export function GradeBadge({ grade }: Pick<CountryTemplate, "grade">) {
  const fits = grade === "fits";
  const Icon = fits ? CheckCircleIcon : ExclamationTriangleIcon;
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium",
        fits
          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
          : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
      )}
    >
      <Icon aria-hidden className="size-4" />
      {gradeNames[grade]}
    </span>
  );
}
