/**
 * PROTOTYPE (#737), throwaway: what recording a day's work looks like, as
 * three variants of a Timesheet section, switched by `?variant=A|B|C`. Stub
 * data in memory; nothing is saved. Lives on the
 * `prototype/737-recording-a-days-work` branch only.
 */
import { useSearchParams } from "react-router";

import { useTimesheet } from "../components/timesheet-prototype/data";
import { PrototypeSwitcher } from "../components/timesheet-prototype/switcher";
import { VariantA } from "../components/timesheet-prototype/variant-a";
import { VariantB } from "../components/timesheet-prototype/variant-b";
import { VariantC } from "../components/timesheet-prototype/variant-c";

export function meta() {
  return [{ title: "Timesheet (prototype)" }];
}

const variants = [
  { key: "A", name: "Week sheet" },
  { key: "B", name: "Month sheet, submitted" },
  { key: "C", name: "Timeline" },
] as const;

export default function TimesheetPrototype() {
  const [params] = useSearchParams();
  // One state for every variant, so flipping keeps what was entered.
  const sheet = useTimesheet();
  const variant = params.get("variant") ?? "A";
  return (
    <>
      {variant === "A" && <VariantA sheet={sheet} />}
      {variant === "B" && <VariantB sheet={sheet} />}
      {variant === "C" && <VariantC sheet={sheet} />}
      <PrototypeSwitcher variants={variants} />
    </>
  );
}
