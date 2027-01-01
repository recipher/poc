import { Moment } from "@poc/ui/components/moment";

/** When a Milestone was Completed and by whom, or nothing while it isn't. */
export function Completion({
  milestone: { completedAt, completedBy },
}: {
  milestone: {
    completedAt: string | null;
    completedBy: { name: string } | null;
  };
}) {
  if (!completedAt) return null;
  return (
    <>
      <Moment at={completedAt} className="whitespace-nowrap" />
      {completedBy && `, by ${completedBy.name}`}
    </>
  );
}
