import { getUser } from "@poc/auth/react-router.server";
import { matchPath, type MiddlewareFunction } from "react-router";

import { logRefusedDownload } from "../data/downloads.server";
import { downloadPath, fileIdSchema } from "./downloads";

/**
 * Logs a Download the App gate refuses (ADR 0114), which never reaches
 * Files' data: someone whose access to all of Files has ended. The root puts
 * it just before the gate.
 */
export const logsRefusedDownloads =
  (): MiddlewareFunction<Response> =>
  async ({ url, context }, next) => {
    const asked = matchPath(downloadPath(":fileId"), url.pathname);
    const file = fileIdSchema.safeParse(asked?.params.fileId);
    const response = await next();
    if (file.success && response.status === 403) {
      logRefusedDownload(file.data, getUser(context).id, "notPermitted");
    }
    return response;
  };
