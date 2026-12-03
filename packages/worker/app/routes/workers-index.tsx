export function meta() {
  return [{ title: "Workers" }];
}

/** Beside the list when no worker is selected. */
export default function WorkersIndex() {
  return <div className="text-sm text-muted-foreground">Select a worker</div>;
}
