// A request body read up to a byte limit and no further (1.20.27, security
// review L5). `req.text()` buffers the whole body before anyone can look at
// its size, so a chunked body without a Content-Length was read whole before
// being refused (capped only by Next's own 10 MB clone limit). This reader
// refuses a declared size over the limit at once and stops reading a
// streamed one the moment it passes the limit. Answers null when too big.
// Shared by the helpdesk JSON reader, the portal's, the chat apps', the
// OAuth registration and the MCP endpoint. readFormCapped is the same for an
// uploaded form, for the routes whose bodies don't pass the proxy and its
// 10 MB cut (src/proxy BIG_BODY_PATHS).

export async function readTextCapped(req: Request, maxBytes: number): Promise<string | null> {
  const declared = req.headers.get("content-length");
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > maxBytes) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString("utf8");
}

/** What a form may weigh on top of the file it carries: its part headers and its other fields. */
const FORM_ENVELOPE = 64 * 1024;

/**
 * An uploaded form whose file may be up to `maxFile` bytes, held to the same
 * rule: `req.formData()` buffers whatever is sent, so an upload over the limit
 * was read whole before it was refused. "too-large" past the limit, null for a
 * body that is not a form. The file's own size is still the route's to check.
 */
export async function readFormCapped(req: Request, maxFile: number): Promise<FormData | "too-large" | null> {
  const max = maxFile + FORM_ENVELOPE;
  const declared = req.headers.get("content-length");
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > max) return "too-large";
  if (!req.body) return null;
  let size = 0;
  const counted = req.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, out) {
        size += chunk.byteLength;
        if (size > max) throw new Error("The form is over its limit.");
        out.enqueue(chunk);
      },
    })
  );
  try {
    return await new Response(counted, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return size > max ? "too-large" : null;
  }
}
