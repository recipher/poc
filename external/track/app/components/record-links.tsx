import {
  accountPage,
  legalEntityPage,
  payGroupPage,
} from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";

import type { Named } from "../data/track.server";

export function LegalEntityLink({
  legalEntity,
}: {
  legalEntity: Named | null;
}) {
  if (!legalEntity) return <>Not known</>;
  return (
    <ShellLink {...legalEntityPage(legalEntity.id)} className="underline">
      {legalEntity.name}
    </ShellLink>
  );
}

/** Unlinked for a Payroll team member who may not open it (ADR 0127). */
export function AccountLink({
  account,
  linked,
}: {
  account: Named | null;
  linked: boolean;
}) {
  if (!account) return <>None</>;
  if (!linked) return <>{account.name}</>;
  return (
    <ShellLink {...accountPage(account.id)} className="underline">
      {account.name}
    </ShellLink>
  );
}

export function PayGroupScheduleLink({
  payGroupId,
  children,
}: {
  payGroupId: string;
  children: React.ReactNode;
}) {
  return (
    <ShellLink {...payGroupPage(payGroupId)} className="underline">
      {children}
    </ShellLink>
  );
}
