import { Badge } from "@poc/ui/components/badge";

export function Tones() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Badge tone="neutral">Not started</Badge>
      <Badge tone="progress">In progress</Badge>
      <Badge tone="success">Completed</Badge>
      <Badge tone="warning">Missing days</Badge>
      <Badge tone="critical">Blocked</Badge>
    </div>
  );
}

export function Variants() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Badge>Enterprise</Badge>
      <Badge variant="secondary">Administrator</Badge>
      <Badge variant="outline">Employer of record</Badge>
      <Badge variant="ghost">Internal</Badge>
      <Badge variant="link">Default</Badge>
    </div>
  );
}
