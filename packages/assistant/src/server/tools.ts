import type { IssuedCredential } from "@poc/auth/react-router.server";
import {
  toolGatherer as sharedGatherer,
  type ToolGatherer,
  type ToolGathererOptions as SharedOptions,
} from "@poc/tools/gather";

import { openPageTool } from "./open-page.ts";

/**
 * A credential for the App `app`, signed for one call (ADR 0091), or why
 * the reply's Session has none.
 */
export type CredentialFor = (app: string) => Promise<IssuedCredential>;

/** How the Apps' Tools are gathered, but for what's always the Assistant's. */
export type ToolGathererOptions = Omit<SharedOptions, "caller" | "reserved">;

/**
 * `@poc/tools/gather`'s gatherer, as the Assistant's replies use it: no
 * App's Tool takes the bare name of one of the Shell's own (ADR 0092).
 */
export function toolGatherer(options: ToolGathererOptions): ToolGatherer {
  return sharedGatherer({
    ...options,
    caller: "The Assistant",
    reserved: [openPageTool.name],
  });
}
