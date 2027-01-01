import type { FieldErrors } from "../hooks/use-inline-checks";

export const mostNoteCharacters = 2_000;

export const noteMessages = {
  text: "Enter a Note",
  shorterText: `Keep the Note to ${mostNoteCharacters.toLocaleString("en-GB")} characters or fewer`,
} as const;

/** The fields the form in `patterns/notes` submits. */
export const noteFields = ["text"] as const;
export type NoteField = (typeof noteFields)[number];

/**
 * What's wrong with a Note, said in the browser before it's sent. The server
 * stays the authority: build its check from the same limit and messages, and
 * test that the two agree.
 */
export function checkNote(
  values: Record<string, string>,
): FieldErrors<NoteField> {
  const text = values.text?.trim() ?? "";
  if (!text) return { text: noteMessages.text };
  if (text.length > mostNoteCharacters) {
    return { text: noteMessages.shorterText };
  }
  return {};
}
