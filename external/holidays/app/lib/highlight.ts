/**
 * The date highlighted on a Country's year, by hovering or focusing a
 * Holiday's row in the list or its day on the calendar, which each
 * highlight in the other: an ISO date, or nothing.
 */
export type Highlight = {
  date: string | undefined;
  set: (date: string | undefined) => void;
};

/**
 * The handlers that highlight `date` while their element is hovered or
 * focused, and clear the highlight after.
 */
export function highlightWhileOn(date: string, { set }: Highlight) {
  return {
    onPointerEnter: () => set(date),
    onPointerLeave: () => set(undefined),
    onFocus: () => set(date),
    onBlur: () => set(undefined),
  };
}
