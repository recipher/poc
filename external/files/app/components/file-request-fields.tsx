import { Checkbox } from "@poc/ui/components/checkbox";
import { DatePicker } from "@poc/ui/components/date-picker";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useId } from "react";

import { fileKindLabel, fileKinds } from "../lib/file-kinds";
import type { Wanted } from "../lib/file-requests";
import { maxTitleLength } from "../lib/transfers";

/** What a File request asks for: its File kinds, title and due date. */
export function FileRequestFields({
  wanted,
  onChange,
}: {
  wanted: Wanted;
  onChange: (wanted: Wanted) => void;
}) {
  const id = useId();
  const { title, kinds, dueOn } = wanted;
  return (
    <>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-sm font-medium">What do you need?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {fileKinds.map((kind) => (
            <label key={kind} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={kinds.includes(kind)}
                onCheckedChange={(on) =>
                  onChange({
                    ...wanted,
                    kinds:
                      on === true
                        ? [...kinds, kind]
                        : kinds.filter((each) => each !== kind),
                  })
                }
              />
              {fileKindLabel(kind)}
            </label>
          ))}
        </div>
      </fieldset>
      <FormField
        name="title"
        id={`${id}-title`}
        label="Title"
        hint="Leave out personal details, such as someone’s name. They see this title as it is."
      >
        {(control) => (
          <Input
            {...control}
            value={title}
            maxLength={maxTitleLength}
            onChange={(event) =>
              onChange({ ...wanted, title: event.target.value })
            }
          />
        )}
      </FormField>
      <FormField name="due" id={`${id}-due`} label="Due date (optional)">
        {(control) => (
          <DatePicker
            {...control}
            name="due"
            className="self-start"
            value={dueOn ?? ""}
            onValueChange={(day) => onChange({ ...wanted, dueOn: day || null })}
          />
        )}
      </FormField>
    </>
  );
}
