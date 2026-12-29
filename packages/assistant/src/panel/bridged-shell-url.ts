import { createContext } from "react";

/** Shell URL when inside a Bridged Shell so links escape the Bridge frame; undefined in the Shell itself. */
export const BridgedShellUrl = createContext<string | undefined>(undefined);
