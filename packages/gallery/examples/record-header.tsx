import { ArrowLeftIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { WorkerStatusBadge } from "@poc/ui/patterns/worker-status-badge";

const details = [
  { label: "Email", value: "kenji@example.com" },
  { label: "Start date", value: "3 March 2025" },
  { label: "Manager", value: "Aisha Khan" },
];

export function Full() {
  return (
    <RecordHeader
      title="Kenji Tanaka"
      badges={
        <>
          <WorkerStatusBadge status="Inactive" />
          <ArchivedBadge />
        </>
      }
      summary={
        <>
          <span>Brightside Ltd</span>
          <span>Monthly</span>
        </>
      }
      actions={
        <div className="flex gap-2">
          <Button variant="outline">Edit</Button>
          <Button variant="outline">Restore</Button>
        </div>
      }
      details={details}
    />
  );
}

export function WithAWayBack() {
  return (
    <RecordHeader
      back={
        <Button variant="ghost" size="icon" aria-label="Back to Workers">
          <ArrowLeftIcon />
        </Button>
      }
      title="Kenji Tanaka"
      details={details}
    />
  );
}

export function TitleAlone() {
  return <RecordHeader title="Kenji Tanaka" details={[]} />;
}
