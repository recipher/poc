import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

/**
 * Puts focus on the `heading` of what setting a Policy up has gone to, or back
 * on its `list`, on a phone: what was pressed may have gone, or be far below
 * what it brought. `moved` says it has gone somewhere, drawn or about to be.
 */
export function useFocusMoved({
  heading,
  list,
  onList,
}: {
  heading: RefObject<HTMLElement | null>;
  list: RefObject<HTMLElement | null>;
  /** Whether the list is alone on the page. */
  onList: boolean;
}) {
  const [moves, setMoves] = useState(0);
  const done = useRef(0);
  useEffect(() => {
    if (moves === done.current) return;
    done.current = moves;
    // Focus that's in the Shell, around the App, stays there.
    if (!document.hasFocus()) return;
    const to = onList
      ? (list.current?.querySelector<HTMLElement>("[aria-current]") ??
        list.current)
      : heading.current;
    // `go` has scrolled already, to above it.
    to?.focus({ preventScroll: !onList });
  }, [moves, heading, list, onList]);
  return useCallback(() => setMoves((moves) => moves + 1), []);
}
