import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";

export function Tones() {
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Alert role="note">
        <AlertTitle>This Pay group has no Workers</AlertTitle>
        <AlertDescription>
          Add one from the Worker’s own page, under Pay group.
        </AlertDescription>
      </Alert>
      <Alert role="note" tone="warning">
        <AlertTitle>Two Pay dates fall on the same day</AlertTitle>
        <AlertDescription>
          You can still approve this Schedule.
        </AlertDescription>
      </Alert>
      <Alert role="note" tone="critical">
        <AlertTitle>This Draft is out of date</AlertTitle>
        <AlertDescription>
          A Holiday has changed since it was made, so it can’t be approved.
          Generate it again.
        </AlertDescription>
      </Alert>
    </div>
  );
}

export function Parts() {
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Alert role="note">
        <AlertTitle>A title alone</AlertTitle>
      </Alert>
      <Alert role="note" tone="warning">
        <AlertDescription>A description alone.</AlertDescription>
      </Alert>
      <Alert role="note" tone="critical">
        <AlertTitle>Couldn’t generate 3 Schedules</AlertTitle>
        <AlertDescription>The other 12 are ready to approve.</AlertDescription>
        <AlertAction>
          <Button size="xs" variant="outline">
            Try again
          </Button>
        </AlertAction>
      </Alert>
    </div>
  );
}
