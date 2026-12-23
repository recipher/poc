/**
 * The source of the post-login Action that puts the User's email in an
 * access token, as `claim`, for the APIs in `audiences` alone (ADR 0101).
 * Auth0 runs it at every sign-in on the tenant, and at every token swap and
 * renewal, so it does nothing for any other and calls nothing outside.
 */
export function emailActionCode({
  claim,
  audiences,
}: {
  claim: string;
  audiences: string[];
}): string {
  return `exports.onExecutePostLogin = async (event, api) => {
  const audiences = ${JSON.stringify(audiences)};
  if (!audiences.includes(event.resource_server?.identifier)) return;
  api.accessToken.setCustomClaim(${JSON.stringify(claim)}, event.user.email);
};
`;
}
