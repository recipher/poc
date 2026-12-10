/**
 * Spread on a text input that should offer no suggestions, as the
 * Administrator's own details aren't a Legal Entity's or a Pay group's.
 * Edge's "Saved info" ignores tokens it doesn't know, and guesses from the
 * name, id and label, so it's told `off` plainly, with `aria-autocomplete`;
 * the `data-*` attributes turn away 1Password, LastPass, Bitwarden and
 * Dashlane.
 */
export const noSuggestions = {
  autoComplete: "off",
  "aria-autocomplete": "none",
  "data-1p-ignore": true,
  "data-lpignore": "true",
  "data-bwignore": true,
  "data-form-type": "other",
} as const;
