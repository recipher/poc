import { UsersIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/components/empty-state";

export function meta() {
  return [{ title: "Workers" }];
}

/**
 * Time's `/`: a placeholder until the Worker list lands. A page, not a
 * resource route, so the App gate's refusal shows the root's error
 * boundary (Not permitted, or FGA unavailable) rather than raw JSON.
 */
export default function Home() {
  return (
    <main className="container mx-auto p-4">
      <h1 className="text-2xl font-semibold">Workers</h1>
      <EmptyState icon={UsersIcon}>
        The Workers you may view will show here.
      </EmptyState>
    </main>
  );
}
