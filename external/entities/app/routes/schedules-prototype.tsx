/**
 * PROTOTYPE (#541), throwaway: #540's variant A (the chosen Schedules
 * section) with a Grid / Calendar switch on its Schedules tab, and three
 * calendars switched with `?variant=1|2|3`. Stub data, nothing saved.
 */
import { useSearchParams } from "react-router";

import { PrototypeSwitcher } from "../components/prototype-switcher";
import CalendarLanes from "../components/schedules-prototype/calendar-lanes";
import CalendarMonth from "../components/schedules-prototype/calendar-month";
import CalendarYear from "../components/schedules-prototype/calendar-year";
import VariantA from "../components/schedules-prototype/variant-a";

const variants = [
  { key: "1", name: "Month", Component: CalendarMonth },
  { key: "2", name: "Year", Component: CalendarYear },
  { key: "3", name: "Party lanes", Component: CalendarLanes },
];

export function meta() {
  return [{ title: "Schedules (prototype)" }];
}

export default function SchedulesPrototype() {
  const [params] = useSearchParams();
  const { key, Component } =
    variants.find(({ key }) => key === params.get("variant")) ?? variants[0]!;
  return (
    <>
      <VariantA key={key} Calendar={Component} />
      <PrototypeSwitcher variants={variants} />
    </>
  );
}
