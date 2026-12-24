/** The tag on a Case, or a Step, the layer above doesn't list. */
export const AddedTag = () => (
  <>
    {" "}
    <span className="rounded bg-amber-100 px-1 text-[11px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      added
    </span>
  </>
);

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
