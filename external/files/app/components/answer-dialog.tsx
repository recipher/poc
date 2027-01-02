import { Button } from "@poc/ui/components/button";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import type { ReactNode } from "react";

import type { Save } from "../lib/use-save";
import { type FieldOf, SaveForm } from "./save-form";

/**
 * A `ConfirmDialog` that asks what happened, or a question of its own, rather than
 * "are you sure?". `onOpen` forgets what was chosen the last time.
 */
export function AnswerDialog<Field extends string>({
  button,
  variant = "outline",
  title,
  description,
  submit,
  save,
  onOpen,
  fields,
  check = () => ({}),
  onSave,
  children,
}: {
  button: string;
  variant?: "default" | "outline";
  title: string;
  description: string;
  submit: { label: string; destructive?: boolean };
  save: Save;
  onOpen?: () => void;
  fields: readonly Field[];
  check?: (values: Record<string, string>) => Partial<Record<Field, string>>;
  onSave: (values: Record<string, string>) => void;
  children: (field: FieldOf<Field>) => ReactNode;
}) {
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant={variant} onClick={onOpen}>
          {button}
        </Button>
      }
      verb={submit.label}
      title={title}
      text={description}
      irreversible={submit.destructive}
      running={save.running}
      error={save.error}
      renderForm={({ children: buttons, ...props }) => (
        <SaveForm
          {...props}
          save={save}
          label={title}
          fields={fields}
          check={check}
          onSave={onSave}
        >
          {({ field }) => (
            <>
              {children(field)}
              {buttons}
            </>
          )}
        </SaveForm>
      )}
    />
  );
}
