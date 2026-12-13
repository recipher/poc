/**
 * PROTOTYPE (#660), throwaway: three variants of Team, an Approver's view of
 * their team's Leave and Absence, on `/team`, switched with `?variant=A|B|C`.
 * Fake data for thirteen Workers, kept in memory across the variants,
 * nothing saved. The black panel bottom left switches who's looking: an
 * Account Owner, a Workforce manager of two Accounts, an Administrator.
 */
import { useSearchParams } from "react-router";

import { PrototypeSwitcher } from "../components/prototype-switcher";
import {
  TeamPrototypePanel,
  TeamProvider,
} from "../components/team-prototype/shared";
import VariantA from "../components/team-prototype/variant-a";
import VariantB from "../components/team-prototype/variant-b";
import VariantC from "../components/team-prototype/variant-c";

const variants = [
  { key: "A", name: "Timeline", Component: VariantA },
  { key: "B", name: "Inbox", Component: VariantB },
  { key: "C", name: "People", Component: VariantC },
];

export function meta() {
  return [{ title: "Team (prototype)" }];
}

export default function TeamPrototype() {
  const [params] = useSearchParams();
  const { Component } =
    variants.find(({ key }) => key === params.get("variant")) ?? variants[0]!;
  return (
    <TeamProvider>
      <Component />
      <TeamPrototypePanel />
      <PrototypeSwitcher variants={variants} />
    </TeamProvider>
  );
}
