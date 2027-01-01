import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import type { TabLinkProps } from "@poc/ui/components/tab-bar";

function link(props: TabLinkProps) {
  return <a {...props} />;
}

const sections = [
  { label: "Workers", href: "#workers", current: true },
  { label: "Pay groups", href: "#pay-groups", current: false },
  { label: "Time off", href: "#time-off", current: false },
];

const action = <Button size="sm">Add Worker</Button>;

function Full() {
  return (
    <div className="-mx-6">
      <AppHeader
        label="Worker"
        action={action}
        sections={sections}
        renderLink={link}
      />
    </div>
  );
}

export function SectionsAndAction() {
  return <Full />;
}

export function LabelAlone() {
  return (
    <div className="-mx-6">
      <AppHeader label="Home" />
    </div>
  );
}

export function WithAnAction() {
  return (
    <div className="-mx-6">
      <AppHeader label="Files" action={<Button size="sm">Upload</Button>} />
    </div>
  );
}

export function OnAPhone() {
  return <Full />;
}
