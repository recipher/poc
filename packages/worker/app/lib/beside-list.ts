import type { oneRecordOutlet } from "@poc/ui/react-router";
import { useOutletContext } from "react-router";

/**
 * What the Workers list tells the page beside it through its `Outlet`'s
 * context: that there's a list to choose from. A User who sees one Worker, or
 * none, has no list.
 */
type BesideListOutlet = typeof oneRecordOutlet & { besideList: true };

export const besideList: BesideListOutlet = {
  oneRecord: false,
  besideList: true,
};

export function useBesideList(): boolean {
  return (
    useOutletContext<Partial<BesideListOutlet> | undefined>()?.besideList ??
    false
  );
}
