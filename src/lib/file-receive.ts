import "server-only";

// A requested file arriving (1.29.1): the one path behind the tray
// (POST /api/file-requests/[id]), the assistant's own upload
// (PUT /api/file-requests/upload) and the /upload/<token> page. Claim first,
// so of two uploads at once only one is read at all; check the person and
// the target again; place the file; record the result for file_status. A
// refused file gives the claim back.

import { getUserById } from "./db";
import { FileRefused, limitFor, placeFile, targetOfRequest, type FileSource, type Placed, type Placer } from "./file-intake";
import { claimRequest, completeRequest, releaseRequest, requestState, type FileRequest } from "./file-requests";

export const REQUEST_GONE = {
  arrived: "That file already arrived.",
  uploading: "That file is already on its way.",
  dismissed: "This request was dismissed.",
  expired: "This request has expired. Ask Claude for the file again.",
  failed: "This request has expired. Ask Claude for the file again.",
} as const;

export async function receiveFile(
  r: FileRequest,
  user: Placer,
  /** Reads the file, given the most bytes the target takes. Refuses with FileRefused. */
  read: (max: number) => Promise<{ buf: Buffer; filename: string }>,
  ctx: { source: FileSource; origin: string; ip: string | null }
): Promise<Placed> {
  const state = requestState(r);
  if (state !== "waiting") throw new FileRefused(REQUEST_GONE[state], state === "uploading" || state === "arrived" ? 409 : 410);
  const target = await targetOfRequest(user, r);
  if (!(await claimRequest(r.id))) throw new FileRefused(REQUEST_GONE.arrived, 409);
  let placed: Placed;
  try {
    const file = await read(await limitFor(target, r.filename));
    placed = await placeFile(user, target, file, { body: r.body_mode, position: r.position, alt: r.alt, note: r.note, ...ctx });
  } catch (e) {
    await releaseRequest(r.id, e instanceof FileRefused ? e.message : "The upload didn't finish.");
    throw e;
  }
  // Outside the try: once a file is placed the claim is never given back, whatever happens to this line.
  await completeRequest(r.id, { ...placed });
  return placed;
}

/** The person a token was made for, when their account can still act. */
export async function requesterOf(r: FileRequest): Promise<Placer> {
  const u = await getUserById(r.user_id);
  if (!u || u.status !== "active" || u.must_change_password === 1) throw new FileRefused("The account this was made for can't add files now.", 403);
  return u;
}

/** One file from a multipart form; the content length is checked before the body is read. */
export function fileFromForm(req: Request) {
  return async (max: number): Promise<{ buf: Buffer; filename: string }> => {
    const { cleanName, tooLarge } = await import("./file-intake");
    if (Number(req.headers.get("content-length") || 0) > max + 64 * 1024) throw tooLarge(max);
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new FileRefused("Expected a file upload.");
    }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new FileRefused("No file was attached.");
    if (file.size > max) throw tooLarge(max);
    return { buf: Buffer.from(await file.arrayBuffer()), filename: await cleanName(file.name) };
  };
}
