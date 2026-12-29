import type { DeleteRole } from "../delete-role.ts";

export function localDeleteRoles(
  deleteRoles: DeleteRole[] = [],
): (DeleteRole & { password: string })[] {
  return deleteRoles.map((deleteRole) => ({
    ...deleteRole,
    password: deleteRole.role,
  }));
}
