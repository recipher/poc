import { Button } from "@poc/ui/components/button";
import { Link } from "react-router";

export function meta() {
  return [{ title: "Worker" }];
}

export default function Home() {
  return (
    <main className="flex min-h-svh flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-semibold">Worker</h1>
      <Button>Button</Button>
      <Link to="/jobs/42" className="underline">
        Job 42
      </Link>
    </main>
  );
}
