import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useState } from "react";

import {
  familyNames,
  families,
  type Family,
  type Type,
  typeFields,
} from "../../lib/policies";
import { useDialogForm } from "../../lib/dialog-form";
import { checkNewType, checkTypeName } from "../../lib/policy-checks";
import { Buttons, FormError, HiddenFields } from "../form-parts";
import { FormDialog } from "../form-dialog";

export function TypeNameDialog({
  type,
  open,
  onOpenChange,
}: {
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
  const { fetcher, saving, server, errors, values } = useDialogForm(close);
  const checks = useInlineChecks({
    fields: typeFields,
    idPrefix: "time-off-type",
    check: type ? checkTypeName : checkNewType,
    server,
  });
  const [family, setFamily] = useState<Family>(
    (values?.family as Family | undefined) ?? "leave",
  );
  return (
    <fetcher.Form
      method="post"
      {...checks.form}
      aria-label={type ? `Rename ${type.name}` : "Add a Type"}
      className="flex flex-col gap-4"
    >
      <HiddenFields
        fields={
          type
            ? { intent: "rename-type", typeId: type.id, name: type.name }
            : { intent: "add-type" }
        }
      />
      <FormField
        {...checks.field("typeName")}
        label="Name"
        hint="Unique across every Type, Archived ones too"
      >
        {(control) => (
          <Input
            {...control}
            name="typeName"
            defaultValue={values?.typeName ?? type?.name ?? ""}
            autoComplete="off"
            required
          />
        )}
      </FormField>
      {!type && (
        <FormField
          {...checks.field("family")}
          group
          label="Family"
          hint={
            family === "leave"
              ? "Planned and asked for. A Policy starts it needing approval, with no backdating, counted."
              : "Reported, not planned. A Policy starts it needing no approval, backdated without limit, not counted. Workers don’t see each other’s."
          }
        >
          {(control) => (
            <RadioGroup
              {...control}
              name="family"
              required
              className="flex-row flex-wrap"
              value={family}
              onValueChange={(next) => setFamily(next as Family)}
            >
              {families.map((option) => (
                <RadioGroupItem key={option} value={option}>
                  {familyNames[option]}
                </RadioGroupItem>
              ))}
            </RadioGroup>
          )}
        </FormField>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={type ? "Save" : "Add"} onCancel={close} />
    </fetcher.Form>
  );
}
