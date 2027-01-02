import { Checkbox } from "@poc/ui/components/checkbox";
import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";

import type { WantedField } from "../lib/file-request-checks";
import { fileKindLabel, fileKinds } from "../lib/file-kinds";
import type { Wanted } from "../lib/file-requests";
import { maxTitleLength } from "../lib/transfers";
import type { FieldOf } from "./save-form";

export function FileRequestFields({
  field,
  wanted,
}: {
  field: FieldOf<WantedField>;
  /** What an edit starts from. */
  wanted?: Wanted;
}) {
  return (
    <>
      <FormField {...field("kinds")} group label="What do you need?">
        {({ "aria-labelledby": labelledBy, ...control }) => (
          <div
            role="group"
            aria-labelledby={labelledBy}
            className="grid gap-3 py-1 sm:grid-cols-2"
          >
            {fileKinds.map((kind, i) => (
              <label key={kind} className="flex items-center gap-2 text-sm">
                <Checkbox
                  {...(i === 0 && control)}
                  name="kinds"
                  value={kind}
                  defaultChecked={wanted?.kinds.includes(kind)}
                />
                {fileKindLabel(kind)}
              </label>
            ))}
          </div>
        )}
      </FormField>
      <FormField
        {...field("title")}
        label="Title"
        hint="Leave out personal details, such as someone’s name. They see this title as it is."
      >
        {(control) => (
          <Input
            {...control}
            name="title"
            required
            defaultValue={wanted?.title}
            maxLength={maxTitleLength}
          />
        )}
      </FormField>
      <FormField {...field("due")} label="Due date (optional)">
        {(control) => (
          <DatePicker
            {...control}
            name="due"
            className="self-start"
            defaultValue={wanted?.dueOn ?? undefined}
          />
        )}
      </FormField>
    </>
  );
}
