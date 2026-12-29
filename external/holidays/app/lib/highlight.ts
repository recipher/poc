export type Highlight = {
  date: string | undefined;
  set: (date: string | undefined) => void;
};

export function highlightWhileOn(date: string, { set }: Highlight) {
  return {
    onPointerEnter: () => set(date),
    onPointerLeave: () => set(undefined),
    onFocus: () => set(date),
    onBlur: () => set(undefined),
  };
}
