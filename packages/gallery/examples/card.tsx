import { Button } from "@poc/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@poc/ui/components/card";

function PayRun({ size }: { size?: "default" | "sm" }) {
  return (
    <Card size={size} className="w-80">
      <CardHeader>
        <CardTitle>March Pay run</CardTitle>
        <CardDescription>Brightside Ltd, Monthly</CardDescription>
        <CardAction>
          <Button size="sm" variant="outline">
            Open
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <p>42 Workers are paid on 31 March.</p>
        <p>Two are missing a bank account.</p>
      </CardContent>
      <CardFooter>Updated by Aisha Khan</CardFooter>
    </Card>
  );
}

export function Sizes() {
  return (
    <div className="flex items-start gap-6">
      <PayRun />
      <PayRun size="sm" />
    </div>
  );
}

export function ContentAlone() {
  return (
    <Card className="w-80">
      <CardContent>Nothing is due this week.</CardContent>
    </Card>
  );
}

export function FooterWithALine() {
  return (
    <Card className="w-80">
      <CardHeader>
        <CardTitle>Pay dates</CardTitle>
      </CardHeader>
      <CardContent>The next is 31 March.</CardContent>
      <CardFooter className="justify-end border-t">
        <Button size="sm">Add a date</Button>
      </CardFooter>
    </Card>
  );
}
