export interface UploadOptions {
  signal?: AbortSignal;
  /** 0 to 100. */
  onProgress?: (percent: number) => void;
}

/**
 * Sends one file as the field `file`, or as the body, and gives back `data` of the answer. With
 * XMLHttpRequest, because `fetch` cannot tell how far an upload is.
 */
export function uploadFile<T>(url: string, file: File, { signal, onProgress, asBody }: UploadOptions & {
  /** Sends the file itself with PUT, as the whole body, to a service that reads no form. */
  asBody?: boolean;
} = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    request.open(asBody ? "PUT" : "POST", url);
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.((event.loaded / event.total) * 100);
    };
    request.onload = () => {
      const answer = request.response as { data?: T; error?: string } | null;
      if (request.status >= 200 && request.status < 300 && answer?.data !== undefined) resolve(answer.data);
      // The host answers this by itself when a file is above its own limit.
      else if (request.status === 413) reject(new Error(answer?.error ?? "This file is too large"));
      else reject(new Error(answer?.error ?? "The upload did not work. Try again."));
    };
    request.onerror = () => reject(new Error("No connection. Check your internet and try again."));
    request.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    request.onloadend = () => signal?.removeEventListener("abort", abort);
    signal?.addEventListener("abort", abort);
    if (signal?.aborted) return reject(new DOMException("Cancelled", "AbortError"));

    if (asBody) return request.send(file);
    const body = new FormData();
    body.set("file", file);
    request.send(body);
  });
}
