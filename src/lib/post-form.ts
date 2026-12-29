// POST (or PUT) a body and say how far it has gone up: fetch can't, so this
// is XMLHttpRequest, falling back to fetch where there is none. Never throws:
// status 0 is "couldn't reach the server" (or stopped by `signal`).
// Client-safe.

export interface PostResult {
  status: number;
  ok: boolean;
  data: Record<string, unknown>;
}

export interface PostOptions {
  method?: "POST" | "PUT";
  headers?: Record<string, string>;
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
}

function parse(text: string): Record<string, unknown> {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export async function postForm(url: string, body: FormData | Blob, { method = "POST", headers = {}, onProgress, signal }: PostOptions = {}): Promise<PostResult> {
  if (signal?.aborted) return { status: 0, ok: false, data: {} };
  if (typeof XMLHttpRequest === "undefined") {
    const res = await fetch(url, { method, headers, body, signal }).catch(() => null);
    if (!res) return { status: 0, ok: false, data: {} };
    return { status: res.status, ok: res.ok, data: parse(await res.text().catch(() => "")) };
  }
  return new Promise((done) => {
    const xhr = new XMLHttpRequest();
    const stop = () => xhr.abort();
    const end = (r: PostResult) => {
      signal?.removeEventListener("abort", stop);
      done(r);
    };
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    if (onProgress) xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded, e.total);
    xhr.onload = () => end({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, data: parse(xhr.responseText) });
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => end({ status: 0, ok: false, data: {} });
    signal?.addEventListener("abort", stop);
    xhr.send(body);
  });
}
