import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { useId, useState } from "react";

import {
  familyNames,
  families,
  type Family,
  type Type,
} from "../../lib/policies";
import { tickClass, useDialogForm } from "../../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./dialog-parts";

/**
 * Adds a Type, with its name and Family, or renames `type`, whose Family
 * never changes. Neither offers it anywhere new.
 */
export function TypeNameDialog({
  type,
  open,
  onOpenChange,
}: {
  /** The Type to rename; none to add one. */
  type?: Type;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={type ? `Rename ${type.name}` : "Add a Type"}
      description={
        type
          ? `It stays in ${familyNames[type.family]}: a Type’s Family never changes.`
          : "No Policy offers it until one sets it. Its Family can’t change later."
      }
    >
      {open && <TypeNameForm type={type} close={close} />}
    </FormDialog>
  );
}

function TypeNameForm({ type, close }: { type?: Type; close: () => void }) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [family, setFamily] = useState<Family>(
    (values?.family as Family | undefined) ?? "leave",
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label={type ? `Rename ${type.name}` : "Add a Type"}
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={type ? "rename-type" : "add-type"}
      />
      {type && <input type="hidden" name="typeId" value={type.id} />}
      <FormField
        name="typeName"
        id={`${id}-name`}
        label="Name"
        hint="Unique across every Type, Archived ones too"
        error={errors.typeName}
      >
        {(control) => (
          <Input
            {...control}
            name="typeName"
            defaultValue={values?.typeName ?? type?.name ?? ""}
            autoComplete="off"
          />
        )}
      </FormField>
      {!type && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Family</legend>
          <div className="flex gap-4">
            {families.map((option) => (
              <label key={option} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="family"
                  value={option}
                  className={tickClass}
                  checked={family === option}
                  onChange={() => setFamily(option)}
                />
                {familyNames[option]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {family === "leave"
              ? "Planned and asked for. A Policy starts it needing approval, with no backdating, counted."
              : "Reported, not planned. A Policy starts it needing no approval, backdated without limit, not counted. Workers don’t see each other’s."}
          </p>
          {errors.family && (
            <p className="text-xs font-medium text-destructive">
              {errors.family}
            </p>
          )}
        </fieldset>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={type ? "Save" : "Add"} onCancel={close} />
    </fetcher.Form>
  );
}
