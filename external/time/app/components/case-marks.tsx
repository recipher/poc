import type { DifferenceKind } from "../lib/policy-differences";

/** Each kind of difference, as its tag says it. */
const tagTexts = {
  different: "different",
  added: "added",
  leftOut: "left out",
} as const satisfies Record<DifferenceKind, string>;

/** The tag on what differs from what it's compared with. */
export const DifferenceTag = ({ kind }: { kind: DifferenceKind }) => (
  <>
    {" "}
    <span className="rounded bg-amber-100 px-1 text-[11px] font-medium whitespace-nowrap text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      {tagTexts[kind]}
    </span>
  </>
);

/** The tag on a Case, or a Step, the layer above doesn't list. */
export const AddedTag = () => <DifferenceTag kind="added" />;

/** What the layer above, `name`, gives a Case or a Step, where that differs: "Spain: 3 days". */
export const AboveGives = ({
  name,
  was = [],
}: {
  name: string;
  was: readonly string[] | undefined;
}) =>
  was.length > 0 && (
    <span className="block text-xs font-normal text-amber-700">
      {name}: {was.join(" · ")}
    </span>
  );
