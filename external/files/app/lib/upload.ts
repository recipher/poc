// Uploading one file from the browser straight to Files' storage (ADR 0112).
import type { Result } from "@poc/db";

import type { SignedUpload } from "../data/files.server";
import {
  type Recipient,
  type SendRefusal,
  sendRefusals,
  type UploadRequest,
} from "./sending";

/** A file that didn't upload: its message is for the person sending it. */
export class UploadFailed extends Error {
  override name = "UploadFailed";
}

/** Where a page asks for a link to upload a file by. */
export const uploadsPath = "/transfers/uploads";

/** The SHA-256 of `file`, in base64. */
async function sha256Of(file: File): Promise<string> {
  let contents: ArrayBuffer;
  try {
    contents = await file.arrayBuffer();
  } catch {
    throw new UploadFailed(
      `${file.name} has changed or moved since you added it. Remove it and add it again.`,
    );
  }
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", contents),
  );
  return btoa(String.fromCharCode(...digest));
}

/** The link to upload `request`'s file by. */
async function signedUpload(
  request: UploadRequest,
  signal: AbortSignal,
): Promise<SignedUpload> {
  const response = await fetch(uploadsPath, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) throw new Error(`${response.status}`);
  const result = (await response.json()) as Result<SignedUpload, SendRefusal>;
  if (!result.ok) throw new UploadFailed(sendRefusals[result.failure]);
  return result.value;
}

/**
 * PUTs `file` to storage, telling `onProgress` how much of it has gone, from
 * 0 to 1: with `XMLHttpRequest`, since `fetch` doesn't say.
 */
function put(
  { url, headers }: SignedUpload,
  file: File,
  { onProgress, signal }: UploadOptions,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) {
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = ({ loaded, total }) =>
      onProgress(total ? loaded / total : 0);
    request.onload = () =>
      request.status === 200
        ? resolve()
        : reject(new Error(`Storage answered ${request.status}`));
    request.onerror = () => reject(new Error("Couldn't reach storage"));
    request.onabort = () => reject(signal.reason);
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}

export interface UploadOptions {
  onProgress: (sent: number) => void;
  signal: AbortSignal;
}

/**
 * Uploads `file`, to be sent to `recipient`, and resolves to the receipt
 * that Send takes for it. Throws `UploadFailed` with what to say, unless it
 * was `signal` that stopped it.
 */
export async function uploadFile(
  file: File,
  recipient: Recipient,
  options: UploadOptions,
): Promise<string> {
  const { signal } = options;
  try {
    const sha256 = await sha256Of(file);
    signal.throwIfAborted();
    const upload = await signedUpload(
      { ...recipient, file: { name: file.name, size: file.size, sha256 } },
      signal,
    );
    await put(upload, file, options);
    return upload.receipt;
  } catch (error) {
    if (error instanceof UploadFailed || signal.aborted) throw error;
    throw new UploadFailed(
      `${file.name} didn’t upload. Check your connection and try again.`,
      { cause: error },
    );
  }
}
