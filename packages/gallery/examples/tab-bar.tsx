import { useState } from "react";
import { TabBar } from "@poc/ui/components/tab-bar";
import type { TabLinkProps } from "@poc/ui/components/tab-bar";

function link(props: TabLinkProps) {
  return <a {...props} />;
}

const tabs = [
  { label: "Profile", href: "#profile", current: false },
  { label: "Time off", href: "#time-off", current: true },
  { label: "Documents", href: "#documents", current: false },
  { label: "Payslips", disabled: true as const },
  { label: "Changes", href: "#changes", current: false },
];

export function CurrentAndDisabled() {
  return <TabBar label="Worker" tabs={tabs} renderLink={link} />;
}

export function AllDisabled() {
  return (
    <TabBar
      label="Worker"
      tabs={[
        { label: "Profile", disabled: true },
        { label: "Time off", disabled: true },
      ]}
    />
  );
}

/** Time off has none, so no badge. */
export function Counts() {
  return (
    <TabBar
      label="Worker"
      tabs={[
        { label: "Requests", href: "#requests", current: true, count: 12 },
        { label: "Time off", href: "#time-off", current: false, count: 0 },
        { label: "Documents", href: "#documents", current: false, count: 3 },
      ]}
      renderLink={link}
    />
  );
}

/** Too many to fit, so they scroll. */
export function OnAPhone() {
  return <TabBar label="Worker" tabs={tabs} renderLink={link} />;
}

const entities = [
  "Legal Entities",
  "Payroll Providers",
  "Milestones",
  "Schedules",
  "Operations Teams",
];

/** The last is current, so the strip has scrolled to it. */
export function LateOnAPhone() {
  const [current, setCurrent] = useState("Operations Teams");
  return (
    <TabBar
      label="Entities"
      tabs={entities.map((label) => ({
        label,
        href: `#${label}`,
        current: label === current,
      }))}
      renderLink={(props) => (
        <a {...props} onClick={() => setCurrent(props.href.slice(1))} />
      )}
    />
  );
}
