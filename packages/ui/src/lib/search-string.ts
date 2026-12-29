export function searchOf(params: URLSearchParams) {
  const parts = [...params].map(([name, value]) =>
    value ? new URLSearchParams({ [name]: value }).toString() : name,
  );
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}
