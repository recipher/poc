import type { DeleteRole } from "../delete-role.ts";

/** An App's delete roles with their local passwords, which are their names. */
export function localDeleteRoles(
  deleteRoles: DeleteRole[] = [],
): (DeleteRole & { password: string })[] {
  return deleteRoles.map((deleteRole) => ({
    ...deleteRole,
    password: deleteRole.role,
  }));
}
