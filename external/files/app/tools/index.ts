import { findFileRequests } from "./find-file-requests.ts";
import { findTransfers } from "./find-transfers.ts";

/** The Tools Files offers the Assistant and External agents, one file each beside this one. */
export const filesTools = [findTransfers, findFileRequests];
