import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId } from "react";

import type { ListedPolicy } from "../../data/policies-data";
import { tickClass } from "../../lib/dialog-form";
import type { PolicyPageData } from "../../data/policy-page.server";
import type { AdoptableTemplate } from "../../lib/country-templates/template";
import { shortDayText } from "../../lib/days";
import { listedName, type SetupDraft } from "./copied-policy";
import { TemplateNotes } from "./template-notes";
import { changeCount } from "./use-policy-setup";
import { atStart, inText, possessive } from "../../lib/place-names";

/**
 * The wizard's first step: start from nothing, from the Country's or Region's template
 * where it has one, with what it rests on, or from a copy of what another
 * Policy, one of `sources`, sets itself.
 */
export function StartStep({
  parentName,
  title,
  template,
  noTemplate,
  adopting,
  onTemplate,
  sources,
  sourceId,
  source,
  sourceLayer,
  setup,
  onSource,
  onNothing,
}: {
  parentName: string;
  /** The new Policy's name. */
  title: string;
  /** The Country's or Region's template, once loaded, if it has one. */
  template: AdoptableTemplate | undefined;
  /** Why it has none, for a Region without one. */
  noTemplate: string | undefined;
  /** Whether the setup was started from it. */
  adopting: boolean;
  onTemplate: () => void;
  /** The Policies that may be copied. */
  sources: ListedPolicy[];
  sourceId: string | undefined;
  source: ListedPolicy | undefined;
  /** The copied Policy's layer, once loaded. */
  sourceLayer: PolicyPageData["stack"][number] | undefined;
  setup: SetupDraft;
  onSource: (sourceId: string | undefined) => void;
  onNothing: () => void;
}) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Start from</legend>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="radio"
          name={`${id}-start`}
          className={tickClass}
          checked={sourceId === undefined && !adopting}
          onChange={onNothing}
        />
        Nothing: everything as {possessive(parentName)}
      </label>
      {template && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name={`${id}-start`}
            className={tickClass}
            checked={adopting}
            onChange={onTemplate}
          />
          {atStart(possessive(title))} template: the least its law gives, as of{" "}
          {shortDayText(template.lawAsOf)}
        </label>
      )}
      {noTemplate && (
        <p className="text-[13px] text-muted-foreground">{noTemplate}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name={`${id}-start`}
            className={tickClass}
            checked={sourceId !== undefined}
            disabled={sources.length === 0}
            onChange={() => onSource(sources[0]?.id)}
          />
          A copy of what another Policy sets itself
        </label>
        {sourceId !== undefined && (
          <Select value={sourceId} onValueChange={onSource}>
            <SelectTrigger aria-label="Policy to copy" className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sources.map((listedPolicy) => (
                <SelectItem key={listedPolicy.id} value={listedPolicy.id}>
                  {listedName(listedPolicy)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {source && (
        <p className="text-sm text-muted-foreground">
          {!sourceLayer
            ? "Loading…"
            : changeCount(setup) === 0
              ? `${atStart(inText(listedName(source)))} sets nothing itself: there’s nothing to copy.`
              : `Copies ${changeCount(setup)} ${changeCount(setup) === 1 ? "setting" : "settings"} from ${inText(listedName(source))}. Change or drop any of them in the next steps.`}
        </p>
      )}
      {template && adopting && <TemplateNotes template={template} />}
    </fieldset>
  );
}
