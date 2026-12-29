import { useEffect } from "react";
import { useNavigate } from "react-router";

const wide = "(min-width: 48rem)";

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
