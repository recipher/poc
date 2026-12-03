/**
 * What a framed app sends its parent after each navigation, so the shell can
 * mirror the app's location and title in its own address bar.
 */
export interface LocationMessage {
  type: "poc:location";
  path: string;
  search: string;
  hash: string;
  title: string;
}

export function locationMessage(
  location: { pathname: string; search: string; hash: string },
  title: string,
): LocationMessage {
  return {
    type: "poc:location",
    path: location.pathname,
    search: location.search,
    hash: location.hash,
    title,
  };
}

export function isLocationMessage(data: unknown): data is LocationMessage {
  if (typeof data !== "object" || data === null) return false;
  const message = data as Record<string, unknown>;
  return (
    message.type === "poc:location" &&
    ["path", "search", "hash", "title"].every(
      (key) => typeof message[key] === "string",
    )
  );
}
