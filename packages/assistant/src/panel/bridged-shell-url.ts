import { createContext } from "react";

/**
 * The Shell's URL in a Bridged Shell, where a reply's Shell links leave the
 * Bridge for their Shell URL in the whole window; none in the Shell itself.
 */
export const BridgedShellUrl = createContext<string | undefined>(undefined);
