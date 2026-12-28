import type { ReactNode } from "react";

import { Remove } from "./remove";

/** A member's Remove, posting `intent=remove` and their `email`. */
export function RemoveMember({
  email,
  consequence,
}: {
  email: string;
  consequence: ReactNode;
}) {
  return (
    <Remove
      label={`Remove ${email}`}
      title={`Remove ${email}?`}
      value={email}
      field="email"
      intent="remove"
      consequence={consequence}
    />
  );
}

/**
 * A listed email domain's Remove, posting `intent=remove-domain` and the
 * `domain`, saying first how many memberships at it that ends.
 */
export function RemoveDomain({
  domain,
  members,
}: {
  domain: string;
  members: number;
}) {
  return (
    <Remove
      label={`Remove ${domain}`}
      title={`Remove ${domain}?`}
      value={domain}
      field="domain"
      intent="remove-domain"
      consequence={
        members === 0
          ? "No member is at it. Nobody at it can be added until it’s listed again."
          : `This ends ${members === 1 ? "1 membership" : `${members} memberships`} at it, at once. Nobody at it can be added until it’s listed again.`
      }
    />
  );
}
