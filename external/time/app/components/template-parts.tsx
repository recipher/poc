import { formatDate } from "@poc/ui/lib/date";
import type { ReactNode } from "react";

import type {
  CountryTemplate,
  TemplateSource,
} from "../lib/country-templates/template";
import { WarningNote } from "./policy-dialogs/dialog-parts";

export function NotReviewed({ children }: { children?: ReactNode }) {
  return (
    <WarningNote>
      Nobody has reviewed this legally. It’s our own reading of the sources
      given, and leaves out collective agreements and pay.
      {children && <> {children}</>}
    </WarningNote>
  );
}

export function Listed({
  title,
  items,
}: {
  title: string;
  items: readonly ReactNode[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul aria-label={title} className="flex list-disc flex-col gap-1 pl-5">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

const sourceKinds = {
  statute: "the law itself",
  official: "official guidance",
  secondary: "not official",
} as const satisfies Record<TemplateSource["kind"], string>;

export function TemplateSources({ sources }: Pick<CountryTemplate, "sources">) {
  return (
    <Listed
      title="Sources"
      items={sources.map(({ url, what, kind, checked }) => (
        <>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {what}
          </a>{" "}
          ({sourceKinds[kind]}), checked {formatDate(checked)}
        </>
      ))}
    />
  );
}
