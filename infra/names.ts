// How a package's slug becomes the start of its resources' and links' names.

/** `worker` → `Worker`, as in `WorkerDatabase`, `WorkerAuth`. */
export function titleCase(slug: string): string {
  return `${slug[0].toUpperCase()}${slug.slice(1)}`;
}
