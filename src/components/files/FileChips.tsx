"use client";

// How files on something being written look (1.29.0, "Paste, drop, see";
// STYLEGUIDE §Attaching files), the same in the desk, Get help, the customer
// portal and a document's Attachments:
//
//   FileChips          a chip per file: a picture's thumbnail or a file icon,
//                      the name, the size (or how far it has gone up), its own
//                      error with Try again, Remove
//   DropVeil           "Drop to attach" over the zone while files are over it
//   AttachFilesButton  the paperclip over a hidden file input

import { useEffect, useRef, useState } from "react";
import { FileText, FileWarning, Paperclip, RotateCw, Upload, X } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { Spinner } from "@/components/Spinner";
import { sizeLabel } from "@/lib/incoming-files";
import type { FileItem, Files } from "./use-file-list";

/** "Uploading 2 files", then "3 files attached": spoken once per change, never per percent. */
function useSpoken<T>(files: Files<T>): string {
  const going = files.items.filter((x) => x.state === "waiting" || x.state === "sending").length;
  const done = files.done.length;
  const count = (n: number) => (n === 1 ? "1 file" : `${n} files`);
  const text = going ? `Uploading ${count(going)}` : done ? `${count(done)} attached` : "";
  const last = useRef(text);
  const [spoken, setSpoken] = useState("");
  useEffect(() => {
    // Nothing to say about what was there when the page opened.
    if (text === last.current) return;
    last.current = text;
    setSpoken(text);
  }, [text]);
  return spoken;
}

function Chip<T>({ item: x, onRemove, onRetry, removable }: { item: FileItem<T>; onRemove: () => void; onRetry: () => void; removable: boolean }) {
  const going = x.state === "waiting" || x.state === "sending" || x.percent !== undefined;
  const failed = x.state === "error";
  return (
    <li
      className={`relative flex max-w-full items-center gap-2 overflow-hidden rounded-lg border bg-surface p-1 text-xs text-slate-600 ${
        failed ? "border-red-200 dark:border-red-500/40" : "border-slate-200"
      }`}
      data-testid="file-chip"
      data-state={x.state}
    >
      {x.preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={x.preview} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover ring-1 ring-slate-200" />
      ) : (
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md bg-slate-100 ${failed ? "text-red-600 dark:text-red-400" : "text-slate-500"}`} aria-hidden>
          {failed ? <FileWarning className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
        </span>
      )}
      <span className="min-w-0">
        <span className="block max-w-56 truncate font-medium text-slate-700">{x.name}</span>
        {failed ? (
          <span role="alert" className="block max-w-72 text-red-600 dark:text-red-400">
            {x.error}
          </span>
        ) : going ? (
          <span className="flex items-center gap-1 text-slate-500">
            <Spinner size="sm" /> {x.state === "waiting" ? "Waiting" : "Uploading…"}
            {x.percent !== undefined && <span className="tabular-nums">{x.percent}%</span>}
          </span>
        ) : (
          <span className="block text-slate-500">{sizeLabel(x.size)}</span>
        )}
      </span>
      {failed && x.again && (
        <button type="button" onClick={onRetry} aria-label={`Try ${x.name} again`} data-tt="Try again" className={iconButtonClass("quiet", "sm")}>
          <RotateCw aria-hidden />
        </button>
      )}
      {removable && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${x.name}`} data-tt="Remove" className={iconButtonClass("quiet", "sm")}>
          <X aria-hidden />
        </button>
      )}
      {going && x.percent !== undefined && (
        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-100" aria-hidden>
          <span className="block h-full bg-compass-600" style={{ width: `${x.percent}%` }} />
        </span>
      )}
    </li>
  );
}

export function FileChips<T>({ files, label = "Attachments", locked = false, className = "" }: { files: Files<T>; label?: string; /** Being sent: nothing can be removed now. */ locked?: boolean; className?: string }) {
  const spoken = useSpoken(files);
  return (
    <>
      <p role="status" className="sr-only">
        {spoken}
      </p>
      {(files.items.length > 0 || files.notice) && (
        <div className={`flex flex-col gap-1.5 print:hidden ${className}`.trim()}>
          {files.items.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={label}>
              {files.items.map((x) => (
                <Chip key={x.key} item={x} onRemove={() => files.remove(x.key)} onRetry={() => files.retry(x.key)} removable={!locked} />
              ))}
            </ul>
          )}
          {files.notice && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {files.notice}
            </p>
          )}
        </div>
      )}
    </>
  );
}

/**
 * Over the zone (which is `relative`) while files are dragged across it. The pointer passes through.
 * `outline` leaves what is under it readable, where the place of the drop matters (a text): the dashed
 * edge and a small label at the top.
 */
export function DropVeil({ over, label = "Drop to attach", outline = false }: { over: boolean; label?: string; outline?: boolean }) {
  if (!over) return null;
  if (outline) {
    return (
      <div aria-hidden data-testid="drop-veil" className="pointer-events-none absolute inset-0 z-20 rounded-xl border-2 border-dashed border-compass-500">
        <span className="sticky top-24 mx-auto mt-2 flex w-fit items-center gap-2 rounded-full border border-compass-200 bg-compass-50 px-3 py-1 text-sm font-medium text-compass-700">
          <Upload className="h-4 w-4" /> {label}
        </span>
      </div>
    );
  }
  return (
    <div
      aria-hidden
      data-testid="drop-veil"
      className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-xl border-2 border-dashed border-compass-500 bg-compass-50/95 text-sm font-medium text-compass-700"
    >
      <span className="inline-flex items-center gap-2">
        <Upload className="h-5 w-5" /> {label}
      </span>
    </div>
  );
}

/** The paperclip. `onOpen` runs before the file window opens (the desk takes the reply lock). */
export function AttachFilesButton({
  onFiles,
  onOpen,
  disabled = false,
  size = "md",
  variant = "bordered",
}: {
  onFiles: (files: File[]) => void;
  onOpen?: () => void;
  disabled?: boolean;
  size?: "sm" | "md";
  /** "quiet" among a toolbar's buttons (the desk's reply box, 1.29.8). */
  variant?: "bordered" | "quiet";
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => {
          onOpen?.();
          input.current?.click();
        }}
        disabled={disabled}
        aria-label="Attach files"
        data-tt="Attach files (or paste or drop them)"
        className={iconButtonClass(variant, size)}
      >
        <Paperclip aria-hidden />
      </button>
    </>
  );
}
