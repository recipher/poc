// @vitest-environment node
import { expect, it } from "vitest";

import { setViewerAddress, viewerAddressHeader } from "./viewer-address";

it("is CloudFront's word, over any the browser sent", () => {
  const event = {
    viewer: { ip: "203.0.113.7" },
    request: { headers: { [viewerAddressHeader]: { value: "10.0.0.1" } } },
  };

  new Function("event", setViewerAddress)(event);

  expect(event.request.headers).toEqual({
    [viewerAddressHeader]: { value: "203.0.113.7" },
  });
});
