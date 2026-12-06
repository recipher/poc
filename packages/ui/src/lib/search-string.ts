/**
 * `params` as a URL's search string, writing a flag with no value, such as
 * `archived`, bare, or nothing for no params. What the Apps' list searches
 * write their links with.
 */
export function searchOf(params: URLSearchParams) {
  const parts = [...params].map(([name, value]) =>
    value ? new URLSearchParams({ [name]: value }).toString() : name,
  );
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}
