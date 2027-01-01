import { createContext, useContext } from "react";

const BesideList = createContext(false);

/** Provided by `ListAndDetail` to what it shows beside its list. */
export const BesideListProvider = BesideList.Provider;

/** Whether there's a list beside this, as in a `ListAndDetail`. */
export function useBesideList(): boolean {
  return useContext(BesideList);
}
