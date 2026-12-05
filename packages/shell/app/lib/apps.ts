/**
 * The iframe URL for a path inside an app: `/worker/jobs/42?x=1` frames
 * `<workerUrl>/jobs/42?x=1`.
 */
export function frameSrc(appUrl: string, splat: string, search: string) {
  return `${appUrl.replace(/\/+$/, "")}/${splat}${search}`;
}
