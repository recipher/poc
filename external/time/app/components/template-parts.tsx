import type { ReactNode } from "react";

import type {
  CountryTemplate,
  TemplateSource,
} from "../lib/country-templates/template";
import { shortDayText } from "../lib/days";
import { AmberNote } from "./policy-dialogs/dialog-parts";

/**
 * What an Administrator is told of a Country's or Region's template (ADR
 * 0120) wherever it's shown: as a Policy is set up, beside a Policy it's
 * compared with and on its own page, in the same words.
 */

/** That nobody has reviewed a template legally, with what `children` add. */
export function NotReviewed({ children }: { children?: ReactNode }) {
  return (
    <AmberNote>
      Nobody has reviewed this legally. It’s our own reading of the sources
      given, and leaves out collective agreements and pay.
      {children && <> {children}</>}
    </AmberNote>
  );
}

/** A titled list, or nothing where it's empty. */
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

/** Each kind of source, strongest first. */
const sourceKinds = {
  statute: "the law itself",
  official: "official guidance",
  secondary: "not official",
} as const satisfies Record<TemplateSource["kind"], string>;

/** Every page a template was written from: its link, its kind and the date it was checked. */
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
          ({sourceKinds[kind]}), checked {shortDayText(checked)}
        </>
      ))}
    />
  );
}
