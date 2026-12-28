import type { ReactNode } from "react";

import type { AdoptableTemplate } from "../../lib/country-templates/template";
import { shortDayText } from "../../lib/days";
import { AmberNote } from "../policy-dialogs/dialog-parts";

/** A titled list in the notes, or nothing where it's empty. */
function Listed({ title, items }: { title: string; items: ReactNode[] }) {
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

/** Names in a sentence: "Sickness", "Sickness and Marriage leave". */
const named = new Intl.ListFormat("en-GB");

/**
 * What an Administrator is told of a Country's template before relying on
 * it (ADR 0120): that nobody has reviewed it legally, a Type it leaves out
 * as it's Archived, what it can't hold, what to do for each Worker, what to
 * know of its Types, and its sources with the date each was checked.
 */
export function TemplateNotes({ template }: { template: AdoptableTemplate }) {
  const { archived, notGiven, about, sources, cannotHold, forEachWorker } =
    template;
  return (
    <div className="flex flex-col gap-3 rounded-md border p-3 text-[13px]">
      <AmberNote>
        Nobody has reviewed this legally. It’s our own reading of the sources
        below, and leaves out collective agreements and pay. Once added, the
        Policy is yours to change and to keep up with the law.
      </AmberNote>
      {archived.length > 0 && (
        <AmberNote>
          {named.format(archived)} {archived.length === 1 ? "is" : "are"}{" "}
          Archived, so this leaves {archived.length === 1 ? "it" : "them"} out.
          To have {archived.length === 1 ? "it" : "them"}, restore{" "}
          {archived.length === 1 ? "it" : "them"} first, then set the Policy up
          again.
        </AmberNote>
      )}
      <p>
        {template.grade === "fits"
          ? "It holds the law’s main rules for a full-time Worker."
          : "It holds the law’s main rules for a full-time Worker only with a workaround, given below."}
        {notGiven.length > 0 &&
          ` It sets nothing for ${named.format(notGiven)}, as the law gives none.`}
      </p>
      <Listed title="What the Policy can’t hold" items={[...cannotHold]} />
      <Listed title="What to do for each Worker" items={[...forEachWorker]} />
      <Listed
        title="What to know of its Types"
        items={about.map(({ type, text }) => (
          <>
            <span className="font-medium">{type}</span>: {text}
          </>
        ))}
      />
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
            </a>
            {kind === "secondary" && " (not official)"}, checked{" "}
            {shortDayText(checked)}
          </>
        ))}
      />
    </div>
  );
}
