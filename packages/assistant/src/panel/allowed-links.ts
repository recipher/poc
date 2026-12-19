import { createContext } from "react";

/**
 * The addresses the Conversation on screen may show as links, each a Shell
 * path, as the server last listed them: a reply's link to anything else
 * shows as its label. None until the server says.
 */
export const AllowedLinks = createContext<readonly string[]>([]);
