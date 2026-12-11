/**
 * PROTOTYPE (#540), throwaway: three variants of the Schedules section on
 * `/schedules`, switched with `?variant=A|B|C`. Stub data, nothing saved.
 */
import { useSearchParams } from "react-router";

import { PrototypeSwitcher } from "../components/prototype-switcher";
import VariantA from "../components/schedules-prototype/variant-a";
import VariantB from "../components/schedules-prototype/variant-b";
import VariantC from "../components/schedules-prototype/variant-c";

const variants = [
  { key: "A", name: "Master–detail", Component: VariantA },
  { key: "B", name: "Overview table", Component: VariantB },
  { key: "C", name: "Work queue", Component: VariantC },
];

export function meta() {
  return [{ title: "Schedules (prototype)" }];
}

export default function SchedulesPrototype() {
  const [params] = useSearchParams();
  const { Component } =
    variants.find(({ key }) => key === params.get("variant")) ?? variants[0]!;
  return (
    <>
      <Component />
      <PrototypeSwitcher variants={variants} />
    </>
  );
}
