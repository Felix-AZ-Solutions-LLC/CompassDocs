// "Claude is waiting for a file" (1.29.1): what the browser and the server
// both know. Client-safe.

/** One waiting file, as the tray shows it (GET /api/file-requests, and `file_requests` on GET /api/notifications). */
export interface WaitingFile {
  id: number;
  /** The name Claude asked for ("quote.pdf"); "" when it named none. */
  filename: string;
  /** Where it goes: the document's title, or "ticket #4127" / "your request #4127". */
  target: string;
  target_url: string;
  /** What happens to it, one plain sentence. */
  outcome: string;
  /** What the assistant wanted to say about it, or "". */
  note: string;
  max_mb: number;
  expires_at: string;
}

/** The bells (one per page, on their own minute) hand on what they fetched; the tray listens. */
export const WAITING_FILES_EVENT = "cdc:file-requests";

export function announceWaitingFiles(list: unknown): void {
  if (typeof window === "undefined" || !Array.isArray(list)) return;
  window.dispatchEvent(new CustomEvent(WAITING_FILES_EVENT, { detail: list }));
}

/** How long each kind of request stays open, minutes. */
export const FILE_REQUEST_MINUTES = { ask: 60, link: 60, command: 10 } as const;

/** How long the Undo on a file Claude added stays, hours; Delete is always there. */
export const CLAUDE_UNDO_HOURS = 24;

/**
 * A pasted screenshot has no name of its own (lib/incoming-files gives it the
 * time): it takes the one that was asked for, when that is the same kind of
 * picture. Any other file keeps its name.
 */
export function askedName(file: File, wanted: string): File {
  if (!wanted || !/^Screenshot \d{4}-\d\d-\d\d at /.test(file.name)) return file;
  const ending = (n: string) => (/\.([a-z0-9]+)$/i.exec(n)?.[1] ?? "").toLowerCase().replace("jpeg", "jpg");
  return ending(wanted) && ending(wanted) === ending(file.name) ? new File([file], wanted, { type: file.type, lastModified: file.lastModified }) : file;
}
