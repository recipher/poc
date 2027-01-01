import type { ReactNode } from "react";

import { Remove } from "./remove";

export function RemoveMember({
  email,
  text,
}: {
  email: string;
  text: ReactNode;
}) {
  return <Remove record={email} field="email" intent="remove" text={text} />;
}

export function RemoveDomain({
  domain,
  members,
}: {
  domain: string;
  members: number;
}) {
  return (
    <Remove
      record={domain}
      field="domain"
      intent="remove-domain"
      irreversible={members > 0}
      text={
        members === 0
          ? "No member is at it. Nobody at it can be added until you add it again."
          : `This ends ${members === 1 ? "1 membership" : `${members} memberships`} at it, at once. You can add it again, but that won’t bring ${members === 1 ? "it" : "them"} back.`
      }
    />
  );
}
