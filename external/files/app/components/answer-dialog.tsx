import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@poc/ui/components/dialog";
import { aroundControl, focusNearest } from "@poc/ui/lib/focus";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import type { Save } from "../lib/use-save";
import { type FieldOf, SaveForm } from "./save-form";
import { Problem } from "./problem";

/**
 * Asks what happened, where a `ConfirmDialog` asks "are you sure?". It stays open
 * while it saves, then closes, or says why not.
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
  const [open, setOpen] = useState(false);
  const { running, error } = save;
  // An error from before it was last opened is out of date.
  const [failed, setFailed] = useState(false);
  const [ran, setRan] = useState(running);
  if (ran !== running) {
    setRan(running);
    if (!running) {
      setFailed(Boolean(error));
      if (!error) setOpen(false);
    }
  }
  const trigger = useRef<HTMLButtonElement>(null);
  const around = useRef<HTMLElement[]>([]);
  useLayoutEffect(() => {
    if (open) around.current = aroundControl(trigger.current);
  }, [open]);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (running) return;
        setFailed(false);
        setOpen(next);
        if (next) onOpen?.();
      }}
    >
      <DialogTrigger ref={trigger} asChild>
        <Button size="sm" variant={variant}>
          {button}
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          // Its button goes once it's answered.
          event.preventDefault();
          focusNearest(around.current);
        }}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <SaveForm
          save={save}
          label={title}
          className="flex flex-col gap-6"
          fields={fields}
          check={check}
          onSave={onSave}
        >
          {({ field }) => (
            <>
              {children(field)}
              <Problem>{failed && error}</Problem>
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={running}>
                    Cancel
                  </Button>
                </DialogClose>
                <Button
                  type="submit"
                  variant={submit.destructive ? "destructive" : "default"}
                  disabled={running}
                >
                  {submit.label}
                </Button>
              </DialogFooter>
            </>
          )}
        </SaveForm>
      </DialogContent>
    </Dialog>
  );
}
