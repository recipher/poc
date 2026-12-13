/**
 * Whether `error` is Postgres refusing a write for the constraint or index
 * named `name`: what a write's check backs up, such as an exclusion
 * constraint or a unique index.
 */
export function violates(error: unknown, name: string): boolean {
  return (
    error instanceof Error && "constraint" in error && error.constraint === name
  );
}
