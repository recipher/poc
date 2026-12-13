/**
 * PROTOTYPE (#662), throwaway: four variants of Policies, an
 * Administrator's view of Time's Types, Policies and Entitlements, on
 * `/policies`, switched with `?variant=A|B|C|D`. Fake data for six Policies
 * and thirteen Workers, kept in memory across the variants, nothing saved.
 * The black panel bottom left shows any Worker's Effective Policy and
 * Entitlements as they now stand, and what's been changed.
 */
import { useSearchParams } from "react-router";

import {
  PoliciesPrototypePanel,
  PoliciesProvider,
} from "../components/policies-prototype/shared";
import VariantA from "../components/policies-prototype/variant-a";
import VariantB from "../components/policies-prototype/variant-b";
import VariantC from "../components/policies-prototype/variant-c";
import VariantD from "../components/policies-prototype/variant-d";
import { PrototypeSwitcher } from "../components/prototype-switcher";

const variants = [
  { key: "A", name: "Layers", Component: VariantA },
  { key: "B", name: "Grid", Component: VariantB },
  { key: "C", name: "Types", Component: VariantC },
  { key: "D", name: "Stack", Component: VariantD },
];

export function meta() {
  return [{ title: "Policies (prototype)" }];
}

export default function PoliciesPrototype() {
  const [params] = useSearchParams();
  const { Component } =
    variants.find(({ key }) => key === params.get("variant")) ?? variants[0]!;
  return (
    <PoliciesProvider>
      <Component />
      <PoliciesPrototypePanel />
      <PrototypeSwitcher variants={variants} />
    </PoliciesProvider>
  );
}
