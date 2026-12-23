import { NoPayRuns } from "../components/no-pay-runs";

export function meta() {
  return [{ title: "Pay groups" }];
}

/** The Pay groups Section, the Pay groups with a Pay run: none yet. */
export default function PayGroups() {
  return (
    <main className="flex flex-1 flex-col px-6">
      <NoPayRuns />
    </main>
  );
}
