export function violates(error: unknown, name: string): boolean {
  return (
    error instanceof Error && "constraint" in error && error.constraint === name
  );
}
