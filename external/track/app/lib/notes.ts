// What a Note's text may be, for the Add note box in the browser and the
// action on the server alike: pure, so both share it.
import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

/** The most characters a Note holds, once trimmed. */
export const mostNoteCharacters = 2_000;

/** What the Add note box says is wrong with its text. */
export const noteMessages = {
  text: "Enter a note",
  shorterText: `Keep the note to ${mostNoteCharacters.toLocaleString("en-GB")} characters or fewer`,
} as const;

/** The fields the Add note box submits. */
export const noteFields = ["text"] as const;
export type NoteField = (typeof noteFields)[number];

/** What's wrong with the Add note box's input, by field: nothing, if empty. */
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
