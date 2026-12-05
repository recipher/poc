/** The role an App connects as, which can't delete: `<app>_app`. */
export function appRole(app: string): string {
  return `${app}_app`;
}
