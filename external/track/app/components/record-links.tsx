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

export function AccountLink({ account }: { account: Named | null }) {
  if (!account) return <>None</>;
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
