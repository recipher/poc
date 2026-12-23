/**
 * The claim that carries the User's email in an Auth0 access token for the
 * gateway or the Apps' tool endpoints (ADR 0101): a post-login Action adds
 * it, and an App's check reads the email from nowhere else. Named by a URL,
 * as Auth0 asks of a custom claim.
 */
export const emailClaim = "https://poc.testglobal.net/email";
