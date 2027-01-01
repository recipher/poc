import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId } from "react";

import type { ListedPolicy } from "../../data/policies-data";
import type { AdoptableTemplate } from "../../lib/country-templates/template";
import { shortDayText } from "../../lib/days";
import { listedName, type SetupDraft } from "./copied-policy";
import { TemplateNotes } from "./template-notes";
import { changeCount } from "./use-policy-setup";
import { atStart, inText, possessive } from "../../lib/place-names";

export function StartFrom({
  parentName,
  title,
  template,
  noTemplate,
  adopting,
  onTemplate,
  sources,
  sourceId,
  source,
  copying,
  setup,
  onSource,
  onNothing,
}: {
  parentName: string;
  title: string;
  template: AdoptableTemplate | undefined;
  noTemplate: string | undefined;
  adopting: boolean;
  onTemplate: () => void;
  sources: ListedPolicy[];
  sourceId: string | undefined;
  source: ListedPolicy | undefined;
  /** Whether the copy is still on its way. */
  copying: boolean;
  setup: SetupDraft;
  onSource: (sourceId: string | undefined) => void;
  onNothing: () => void;
}) {
  const id = useId();
  const copies = changeCount(setup);
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup
        aria-label="Start from"
        value={
          adopting ? "template" : sourceId === undefined ? "nothing" : "copy"
        }
        onValueChange={(from) => {
          if (from === "nothing") onNothing();
          else if (from === "template") onTemplate();
          else onSource(sources[0]?.id);
        }}
      >
        <RadioGroupItem value="nothing">
          Nothing: everything as {possessive(parentName)}
        </RadioGroupItem>
        {template && (
          <RadioGroupItem value="template">
            {atStart(possessive(title))} template: the least its law gives, as
            of {shortDayText(template.lawAsOf)}
          </RadioGroupItem>
        )}
        {noTemplate && (
          <p className="text-sm text-muted-foreground">{noTemplate}</p>
        )}
        <RadioGroupItem value="copy" disabled={sources.length === 0}>
          A copy of what another Policy sets itself
        </RadioGroupItem>
      </RadioGroup>
      {source && (
        <FormField
          name="source"
          id={`${id}-source`}
          label="Policy to copy"
          hint={
            copying
              ? "Loading…"
              : copies === 0
                ? `${atStart(inText(listedName(source)))} sets nothing itself: there’s nothing to copy.`
                : `Copies ${copies} ${copies === 1 ? "setting" : "settings"} from ${inText(listedName(source))}. Change or drop any of them in the list.`
          }
        >
          {(control) => (
            <Select value={source.id} onValueChange={onSource}>
              <SelectTrigger {...control} className="w-64">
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
        </FormField>
      )}
      {template && adopting && <TemplateNotes template={template} />}
    </div>
  );
}
