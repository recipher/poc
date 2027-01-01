import { Badge } from "@poc/ui/components/badge";

const names = {
  "carry-over": "Carry-over · System",
  adjustment: "Adjustment",
  "yearly-addition": "Yearly addition",
};

/** What made a line of an Entitlement: a kind, so it has no Tone. */
export const RecordBadge = ({ kind }: { kind: keyof typeof names }) => (
  <Badge variant="outline">{names[kind]}</Badge>
);
