import { Badge } from "@poc/ui/components/badge";

import type { DifferenceKind } from "../lib/policy-differences";

const tagTexts = {
  different: "different",
  added: "added",
  leftOut: "left out",
} as const satisfies Record<DifferenceKind, string>;

export const DifferenceTag = ({ kind }: { kind: DifferenceKind }) => (
  <>
    {" "}
    <Badge variant="outline">{tagTexts[kind]}</Badge>
  </>
);

export const AddedTag = () => <DifferenceTag kind="added" />;

export const AboveGives = ({
  name,
  was = [],
}: {
  name: string;
  was: readonly string[] | undefined;
}) =>
  was.length > 0 && (
    <span className="block text-xs font-normal text-warning-text">
      {name}: {was.join(" · ")}
    </span>
  );
