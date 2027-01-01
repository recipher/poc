import { ChatBubbleLeftIcon } from "@heroicons/react/20/solid";
import * as React from "react";

import { Button } from "../components/button";
import { FormField } from "../components/form-field";
import { Moment } from "../components/moment";
import { Pager, type PagerLinkProps } from "../components/pager";
import { Textarea } from "../components/textarea";
import { type FieldErrors, useInlineChecks } from "../hooks/use-inline-checks";
import {
  checkNote,
  mostNoteCharacters,
  type NoteField,
  noteFields,
} from "../lib/note";
import type { Noun } from "../lib/noun";
import { NothingYet } from "./empty-state";

export interface Note {
  id: string;
  by: { name: string };
  /** An ISO string is how JSON carries one. */
  at: Date | string;
  text: string;
}

/** What the App's own form element must take, its `children` included. */
export type NoteFormProps = Omit<
  React.ComponentProps<"form">,
  "action" | "method" | "encType" | "ref"
>;

export interface NoteFormState {
  /** From when one is sent until the page shows it, or why not. */
  adding: boolean;
  /** How many have been added here: the form starts again, empty, after each. */
  added: number;
  /** What the server refused. */
  invalid?: { errors: FieldErrors<NoteField>; values: Record<string, string> };
  renderForm: (props: NoteFormProps) => React.ReactElement;
}

interface NotesProps {
  notes: readonly Note[];
  page: number;
  pages: number;
  href: (page: number) => string;
  renderLink: (props: PagerLinkProps) => React.ReactElement;
  form?: NoteFormState;
}

const noun: Noun = { one: "Note", many: "Notes", a: "a", it: "it" };

/**
 * A record's Notes, newest first, under the form that adds one. What was written
 * stays as it was: a Note can't be edited or deleted. What the product records
 * about a record by itself is a Change, for `ChangesTab`.
 *
 * It draws the page of `notes` it's given. Give `form` only to a User who may add
 * one. Its `renderForm` draws the App's own form, which submits the field `text`,
 * and must pass on every prop it's given. In a React Router App that's a `<Form
 * method="post">`, and `useAddingNote` has `adding` and `added`. The server's check
 * of `text` uses the limit and messages in `lib/note`.
 *
 * Where the next record opens in the same place, as in a `ListAndDetail`, `key` it by
 * the record, or a Note half written moves on to the next one.
 *
 * As one is sent, focus goes back to the box, and stays there once it's added,
 * unless the User has moved it. The App says how it went in a toast.
 */
export function Notes({
  notes,
  page,
  pages,
  href,
  renderLink,
  form,
}: NotesProps) {
  return (
    <div className="flex flex-col gap-4">
      {form && <NoteForm {...form} />}
      {notes.length === 0 ? (
        <NothingYet icon={ChatBubbleLeftIcon} noun={noun} />
      ) : (
        <>
          <ul aria-label="Notes" className="flex flex-col divide-y">
            {notes.map((note) => (
              <li key={note.id} className="flex flex-col gap-1 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{note.by.name}</span>
                  <Moment
                    at={note.at}
                    show="ago"
                    className="text-sm text-muted-foreground"
                  />
                </div>
                <p className="text-sm break-words whitespace-pre-wrap">
                  {note.text}
                </p>
              </li>
            ))}
          </ul>
          <Pager
            label="Notes pages"
            page={page}
            pages={pages}
            href={href}
            renderLink={renderLink}
          />
        </>
      )}
    </div>
  );
}

function NoteForm({ adding, added, invalid, renderForm }: NoteFormState) {
  const box = React.useRef<HTMLTextAreaElement>(null);
  const wasAdding = React.useRef(adding);
  React.useEffect(() => {
    if (wasAdding.current === adding) return;
    wasAdding.current = adding;
    // The button is disabled as a Note is sent, and the box is a new one once
    // it's added: either would leave focus nowhere.
    const active = document.activeElement;
    const lost =
      !active || active === document.body || active.matches(":disabled");
    // Focus that's in the Shell, around the App, stays there.
    if (lost && document.hasFocus()) box.current?.focus();
  }, [adding]);

  return (
    <NoteFields
      key={added}
      box={box}
      adding={adding}
      invalid={invalid}
      renderForm={renderForm}
    />
  );
}

function NoteFields({
  box,
  adding,
  invalid,
  renderForm,
}: Omit<NoteFormState, "added"> & {
  box: React.Ref<HTMLTextAreaElement>;
}) {
  const checks = useInlineChecks({
    fields: noteFields,
    check: checkNote,
    idPrefix: "note",
    server: invalid,
  });

  return renderForm({
    className: "flex flex-col gap-2",
    ...checks.form,
    children: (
      <>
        <FormField
          {...checks.field("text")}
          label="Add a Note"
          hint={`Plain text, up to ${mostNoteCharacters.toLocaleString("en-GB")} characters`}
        >
          {(control) => (
            <Textarea
              {...control}
              ref={box}
              name="text"
              defaultValue={invalid?.values.text ?? ""}
              rows={3}
            />
          )}
        </FormField>
        <Button
          type="submit"
          size="sm"
          className="self-start"
          disabled={adding}
        >
          Add Note
        </Button>
      </>
    ),
  });
}
