import { useEffect } from "react";
import { useNavigate } from "react-router";

/** From `md` up, where the list has room beside a Policy. */
const wide = "(min-width: 48rem)";

/**
 * Policies opens at the Default Policy, beside the list. Below `md`, where
 * the list and a Policy don't both fit, it's the list alone.
 */
export default function PoliciesIndex() {
  const navigate = useNavigate();
  useEffect(() => {
    // Where the width can't be told, as in tests, it's wide.
    if (window.matchMedia?.(wide).matches ?? true) {
      void navigate("/policies/default", { replace: true });
    }
  }, [navigate]);
  return null;
}
