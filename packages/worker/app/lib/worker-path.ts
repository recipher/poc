/** The Worker's detail page, keeping the list's search from `request`'s URL. */
export function workerPath(request: Request, id: string) {
  return `/workers/${id}${new URL(request.url).search}`;
}
