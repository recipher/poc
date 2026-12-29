import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

export const mostNoteCharacters = 2_000;

export const noteMessages = {
  text: "Enter a note",
  shorterText: `Keep the note to ${mostNoteCharacters.toLocaleString("en-GB")} characters or fewer`,
} as const;

export const noteFields = ["text"] as const;
export type NoteField = (typeof noteFields)[number];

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
