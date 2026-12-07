/** The parts of a mouse event that say how a link was clicked. */
export interface Click {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * Whether a click on a link is one the browser would follow in place: the
 * left button, with no modifier keys (no new tab or window, no download).
 * A link may take such a click over to navigate itself; any other it leaves
 * to the browser and the link's `href`.
 */
export function isPlainClick(event: Click): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
