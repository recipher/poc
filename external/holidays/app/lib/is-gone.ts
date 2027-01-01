/** Whether a Holiday no longer counts, and shows only with Show removed. */
export const isGone = ({
  removed,
  dropped,
}: {
  removed: boolean;
  dropped: boolean;
}) => removed || dropped;
