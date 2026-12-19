import { assistantCancelProposalAction } from "../lib/assistant.server";

/**
 * `POST /assistant/proposals/cancel`: cancels a Proposal of the User's that
 * still waits to be confirmed (`@poc/assistant`'s `cancelProposalAction`).
 */
export const action = assistantCancelProposalAction;
