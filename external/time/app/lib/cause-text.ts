/** The stored causes that write a state without the glossary's capital. */
const causeLabels: Partial<Record<string, string>> = {
  "Pay group archived": "Pay group Archived",
  "Legal Entity archived": "Legal Entity Archived",
  "Account archived": "Account Archived",
  "Worker archived": "Worker Archived",
};

/**
 * A Change's reason or cause as a page says it: one stored never changes
 * (`systemCauses`), and one a User typed is shown as it is.
 */
export const causeText = (cause: string) => causeLabels[cause] ?? cause;
