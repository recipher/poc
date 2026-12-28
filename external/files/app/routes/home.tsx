import { AppHeader } from "@poc/chrome/components/app-header";

/** Files' landing page: its App header (ADR 0096), over nothing yet. */
export default function Home() {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Files" />
      <p className="p-6 text-sm text-muted-foreground">No transfers yet.</p>
    </div>
  );
}
