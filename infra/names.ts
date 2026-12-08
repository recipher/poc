// How a package's slug becomes the start of its resources' and links' names.

/** `worker` → `Worker`, as in `WorkerDatabase`, `WorkerAuth`. */
export function titleCase(slug: string): string {
  return `${slug[0].toUpperCase()}${slug.slice(1)}`;
}

/**
 * A database role → the start of its link's name: `service_retention` →
 * `ServiceRetention`, as in `ServiceRetentionDatabase`.
 */
export function roleName(role: string): string {
  return role.split("_").map(titleCase).join("");
}
