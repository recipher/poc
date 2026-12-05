/** The read-only role an App connects as: `<app>_app`. */
export function appRole(app: string): string {
  return `${app}_app`;
}
