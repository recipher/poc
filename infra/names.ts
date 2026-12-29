// How a package's slug becomes the start of its resources' and links' names.

export function titleCase(slug: string): string {
  return `${slug[0].toUpperCase()}${slug.slice(1)}`;
}

export function roleName(role: string): string {
  return role.split("_").map(titleCase).join("");
}
