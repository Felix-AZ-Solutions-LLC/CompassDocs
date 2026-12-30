"use client";

// Attachments on a request or a reply. Files go up one by one to the
// helpdesk's upload route (its size and type limits) as soon as they are
// picked, pasted or dropped, show as chips with a remove control while the
// message is being written, and travel with it as [{id, name, size, type}]
// (POST /api/helpdesk/attachments, unbound until a request or reply carries
// the id; GET …/[id] is the access-checked download). Sending waits for every
// upload to land. 1.29.0: the list, the chips and the drop zone are the
// shared ones (components/files); this is what the helpdesk adds to them.
// Shared by Get help, the desk's composer and its New ticket window.

import { Paperclip } from "lucide-react";
import { DownloadFile, FileLink } from "@/components/files/FileLink";
import { useFileList, sentItem, type FileItem, type Files } from "@/components/files/use-file-list";
import { isPicture, sizeLabel } from "@/lib/incoming-files";
import type { HdAttachment } from "@/lib/helpdesk/types";
import { uploadHelpdeskFile } from "../upload-file";

/** One message carries at most this many files (the API's own cap is the authority). */
export const MAX_FILES = 10;

/** What a refused upload says: the server's sentence, else one that names the file and the reason. */
function uploadError(status: number, serverError: string, name: string): string {
  if (status === 413) return `“${name}” is too big to attach.${serverError && !/too (big|large)/i.test(serverError) ? ` ${serverError}` : ""}`;
  if (status === 415) return `“${name}” is a kind of file that can't be attached.`;
  return serverError || `Couldn't attach “${name}”.`;
}

/** A file the desk already has, as a chip: a reply handed over from another window, or (1.29.1) a Claude draft's. */
export const sentHelpdeskFile = (f: HdAttachment): FileItem<HdAttachment> =>
  sentItem(f, { name: f.name, size: f.size, type: f.type, preview: isPicture(f.type) ? `/api/helpdesk/attachments/${f.id}` : undefined });

/** `initial`: files already uploaded, for a reply handed over from another window. */
export function useHelpdeskFiles(initial: HdAttachment[] = []): Files<HdAttachment> {
  return useFileList<HdAttachment>({
    max: MAX_FILES,
    initial: () => initial.map(sentHelpdeskFile),
    send: async (file, onPercent, signal) => {
      const r = await uploadHelpdeskFile(file, onPercent, signal);
      if (r.ok) return { ok: true, value: r.attachment };
      return { ok: false, error: uploadError(r.status, r.error, file.name), again: r.status === 0 || r.status === 429 || r.status >= 500 };
    },
  });
}

/** A sent file: its name opens it in a new tab, and Download is beside it (the route checks the viewer may see the ticket). */
export function AttachmentLinks({ files, base = "/api/helpdesk/attachments" }: { files: HdAttachment[]; base?: string }) {
  if (!files?.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id} className="inline-flex max-w-full items-center rounded-md border border-slate-200 bg-surface pr-0.5">
          <FileLink
            href={`${base}/${f.id}`}
            name={f.name}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
            <span className="truncate">{f.name}</span>
            <span className="shrink-0 text-slate-500">{f.size ? sizeLabel(f.size) : ""}</span>
          </FileLink>
          <DownloadFile href={`${base}/${f.id}`} name={f.name} />
        </li>
      ))}
    </ul>
  );
}
