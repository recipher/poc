import { assistantConfirmProposalAction } from "../lib/assistant.server";

/**
 * `POST /assistant/proposals/confirm`: does a Proposal of the User's, once,
 * on their Confirm (`@poc/assistant`'s `confirmProposalAction`).
 */
export const action = assistantConfirmProposalAction;
