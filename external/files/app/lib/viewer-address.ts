// The network address of whoever asked, kept with a Download (ADR 0114).
// Imports nothing, as `sst.config.ts` reads it too.

/**
 * The header CloudFront gives Files' server the address in. Files' own, as
 * `X-Forwarded-For` starts with whatever the browser chose to send.
 */
export const viewerAddressHeader = "x-files-viewer-address";

/**
 * What CloudFront's viewer request function runs first to set it, over any
 * the browser sent.
 */
export const setViewerAddress = `event.request.headers["${viewerAddressHeader}"] = { value: event.viewer.ip };`;
