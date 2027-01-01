import { Button } from "@poc/ui/components/button";
import { RecordProfile } from "@poc/ui/patterns/record-profile";
import { WorkerStatusBadge } from "@poc/ui/patterns/worker-status-badge";

const details = [
  { label: "Email", value: "kenji@example.com" },
  { label: "Start date", value: "3 March 2025" },
];

export function Full() {
  return (
    <div className="w-list-column">
      <RecordProfile
        title="Kenji Tanaka"
        badges={<WorkerStatusBadge status="On leave" />}
        summary="Brightside Ltd"
        actions={
          <>
            <Button variant="outline">Edit</Button>
            <Button variant="outline">Archive</Button>
          </>
        }
        details={details}
      />
    </div>
  );
}

export function TitleAndDetails() {
  return (
    <div className="w-list-column">
      <RecordProfile title="Kenji Tanaka" details={details} />
    </div>
  );
}
