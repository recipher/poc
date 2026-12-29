import { isIP } from "node:net";

import type { RequestedFrom } from "../data/files.server";
import { viewerAddressHeader } from "./viewer-address";

const maxBrowserLength = 500;

/**
 * Where `request` came from, to keep with a Download. No address is known off
 * deployed stages, which have no CloudFront.
 */
export function requestedFrom({ headers }: Request): RequestedFrom {
  const address = headers.get(viewerAddressHeader) ?? "";
  return {
    networkAddress: isIP(address) ? address : null,
    browser: headers.get("User-Agent")?.slice(0, maxBrowserLength) || null,
  };
}
