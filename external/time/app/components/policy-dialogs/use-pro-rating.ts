import { useState } from "react";

import type { PerLeaveYear } from "../../lib/policies";

type Says = Pick<PerLeaveYear, "proRate" | "scalesUp"> | undefined;

export function useProRating(
  values: Record<string, string> | undefined,
  initial: Says,
  own: Says,
  above: Says,
) {
  const [proRate, onProRate] = useState(
    values
      ? values.proRate !== undefined
      : (initial ?? above)?.proRate !== false,
  );
  const [scalesUp, onScalesUp] = useState(
    values
      ? values.scalesUp !== undefined
      : (own?.scalesUp ?? above?.scalesUp) === true,
  );
  return {
    proRate,
    onProRate,
    scalesUp,
    onScalesUp,
    // Left off, it goes unsaid unless there's something it turns off.
    sendsScalesUp:
      scalesUp || above?.scalesUp === true || own?.scalesUp != null,
  };
}
