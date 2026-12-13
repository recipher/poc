/**
 * PROTOTYPE (#659), throwaway: three variants of My time, a Worker's own
 * Leave and Absence, on `/my-time`, switched with `?variant=A|B|C`. Fake
 * data for one Worker, kept in memory across the variants, nothing saved.
 */
import { useSearchParams } from "react-router";

import {
  PrototypePanel,
  StoreProvider,
} from "../components/my-time-prototype/shared";
import VariantA from "../components/my-time-prototype/variant-a";
import VariantB from "../components/my-time-prototype/variant-b";
import VariantC from "../components/my-time-prototype/variant-c";
import { PrototypeSwitcher } from "../components/prototype-switcher";

const variants = [
  { key: "A", name: "Calendar", Component: VariantA },
  { key: "B", name: "Balances and list", Component: VariantB },
  { key: "C", name: "Ledger", Component: VariantC },
];

export function meta() {
  return [{ title: "My time (prototype)" }];
}

export default function MyTimePrototype() {
  const [params] = useSearchParams();
  const { Component } =
    variants.find(({ key }) => key === params.get("variant")) ?? variants[0]!;
  return (
    <StoreProvider>
      <Component />
      <PrototypePanel />
      <PrototypeSwitcher variants={variants} />
    </StoreProvider>
  );
}
