import { useCallback } from "react";

/**
 * A ref for a strip of links that scrolls sideways. It brings the link with
 * `aria-current="page"` into view when the strip appears and when `current`
 * changes, and otherwise leaves the strip where the User scrolled it.
 */
export function useCurrentInView(
  /** What tells the current link from the others, such as its label. */
  current: string | undefined,
) {
  return useCallback(
    (strip: HTMLElement | null) => {
      if (!strip || current === undefined) return;
      showCurrent(strip);
      // The web font's letters are wider than those that stand in for it, so
      // they push the link out again, unless the User has scrolled since.
      const left = strip.scrollLeft;
      let replaced = false;
      // jsdom has no `fonts`.
      void (document.fonts as FontFaceSet | undefined)?.ready.then(() => {
        if (!replaced && strip.scrollLeft === left) showCurrent(strip);
      });
      return () => {
        replaced = true;
      };
    },
    // A new `current` makes a new ref, which React calls again.
    [current],
  );
}

/** Sets `scrollLeft`, as `scrollIntoView` would scroll the page too. */
function showCurrent(strip: HTMLElement) {
  const link = strip.querySelector('[aria-current="page"]');
  if (!link) return;
  const edges = strip.getBoundingClientRect();
  const { left, right, width } = link.getBoundingClientRect();
  // Rounded outwards, as a browser may round `scrollLeft` to a whole pixel.
  if (left < edges.left || width > edges.width)
    strip.scrollLeft += Math.floor(left - edges.left);
  else if (right > edges.right)
    strip.scrollLeft += Math.ceil(right - edges.right);
}
