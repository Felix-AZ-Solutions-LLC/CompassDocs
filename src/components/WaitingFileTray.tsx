"use client";

// "Claude is waiting for a file" (1.29.1, STYLEGUIDE §Overlays, The waiting
// file tray): when a file exists only in a chat, the connector's add_file
// asks for it here, in any open CompassDocs tab and the desk. Drop it, paste
// it or choose it; it goes where Claude said, under the person's own rights.
// The drop, the chip and its progress are the shared pieces
// (components/files); how it ended is a notice, with Undo on a document.
//
// Nobody waits on a poll of its own. The first list comes with the page; the
// bell's minute brings the next (GET /api/notifications carries it); and a
// tab that comes back into view asks once, which is the moment that matters:
// the person has just come from the chat. Only while a file is waiting does
// the tray itself ask, every 15 seconds and only in view, so that a file sent
// or dismissed in another tab goes from this one.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileUp, Sparkles, X } from "lucide-react";
import { buttonClass, iconButtonClass } from "./Button";
import { toast } from "./Toasts";
import { toastUndo } from "./toast-undo";
import { DropVeil, FileChips } from "./files/FileChips";
import { useFileIntake } from "./files/use-file-intake";
import { useFileList } from "./files/use-file-list";
import { askedName, WAITING_FILES_EVENT, type WaitingFile } from "@/lib/file-requests-shared";
import { filesFromPaste, sizeLabel } from "@/lib/incoming-files";
import { overlayOpen } from "@/lib/overlay-stack";
import { postForm } from "@/lib/post-form";

const WHILE_WAITING_MS = 15_000;
/** A tab that comes into view asks at most this often. */
const IN_VIEW_MS = 4_000;

function closesIn(expires: string): string {
  const min = Math.ceil((new Date(expires).getTime() - Date.now()) / 60_000);
  if (min >= 60) return "Closes by itself in 1 hour";
  return min <= 1 ? "Closes by itself in a minute" : `Closes by itself in ${min} minutes`;
}

const nameOf = (w: WaitingFile) => w.filename || "a file";

export function WaitingFileTray({ initial }: { initial: WaitingFile[] }) {
  const router = useRouter();
  // Set after mount: the minutes left are the browser's clock, not the server's.
  const [list, setList] = useState<WaitingFile[]>([]);
  const asked = useRef(0);
  /** A file is on its way: what the server lists meanwhile must not take its card away. */
  const sending = useRef(false);

  useEffect(() => setList(initial), [initial]);

  const load = useCallback(async () => {
    asked.current = Date.now();
    try {
      const res = await fetch("/api/file-requests", { cache: "no-store" });
      if (!res.ok || sending.current) return;
      setList((await res.json()).file_requests ?? []);
    } catch {
      // A network hiccup: the next look catches up.
    }
  }, []);

  useEffect(() => {
    const fromBell = (e: Event) => !sending.current && setList((e as CustomEvent<WaitingFile[]>).detail);
    const inView = () => {
      if (document.visibilityState === "visible" && Date.now() - asked.current > IN_VIEW_MS) void load();
    };
    window.addEventListener(WAITING_FILES_EVENT, fromBell);
    document.addEventListener("visibilitychange", inView);
    // A window beside the chat never hides: a click back into it is the same moment.
    window.addEventListener("focus", inView);
    return () => {
      window.removeEventListener(WAITING_FILES_EVENT, fromBell);
      document.removeEventListener("visibilitychange", inView);
      window.removeEventListener("focus", inView);
    };
  }, [load]);

  const waiting = list.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => document.visibilityState === "visible" && void load(), WHILE_WAITING_MS);
    return () => clearInterval(t);
  }, [waiting, load]);

  const gone = (id: number) => setList((l) => l.filter((x) => x.id !== id));

  async function dismiss(id: number) {
    gone(id);
    try {
      const res = await fetch(`/api/file-requests/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
    } catch {
      void load();
    }
  }

  const current = list[0];
  return (
    <>
      {/* Always there, so a file asked for later is an announcement. Focus is never taken.
          A plain live region: this is on every page, whose own status is the page's. */}
      <div aria-live="polite" aria-atomic className="sr-only" data-testid="waiting-file-said">
        {current ? `Claude is waiting for ${nameOf(current)}, for ${current.target}.` : ""}
      </div>
      {current && (
        <Card
          key={current.id}
          w={current}
          more={list.length - 1}
          onBusy={(b) => {
            sending.current = b;
          }}
          onDismiss={() => void dismiss(current.id)}
          onPlaced={() => {
            gone(current.id);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/** What the server says once the file is in; `undo_attachment` when this person may take it back. */
interface Sent {
  message: string;
  added: string;
  undo_attachment?: number;
}

function Card({ w, more, onBusy, onDismiss, onPlaced }: { w: WaitingFile; more: number; onBusy: (busy: boolean) => void; onDismiss: () => void; onPlaced: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null);
  const live = useRef({ onBusy, onPlaced });
  live.current = { onBusy, onPlaced };

  const files = useFileList<Sent>({
    max: 1,
    tooMany: "Claude is waiting for one file.",
    check: (f) => (f.size > w.max_mb * 1024 * 1024 ? `“${f.name}” is too big (${sizeLabel(f.size)}). Files here can be up to ${w.max_mb} MB.` : f.size === 0 ? `“${f.name}” is empty.` : null),
    send: async (file, onPercent, signal) => {
      const body = new FormData();
      body.append("file", file);
      const r = await postForm(`/api/file-requests/${w.id}`, body, { signal, onProgress: (sent, all) => onPercent(Math.floor((sent / all) * 100)) });
      if (r.ok) return { ok: true, value: r.data as unknown as Sent };
      return { ok: false, error: typeof r.data.error === "string" ? r.data.error : `Couldn't add “${file.name}”.`, again: r.status === 0 || r.status === 429 || r.status >= 500 };
    },
  });
  const { add, busy, done } = files;
  const take = (list: File[]) => add(list.map((f) => askedName(f, w.filename)));
  const intake = useFileIntake({ onFiles: take, onFolders: files.addFolders, disabled: busy });

  useEffect(() => {
    live.current.onBusy(busy);
    return () => live.current.onBusy(false);
  }, [busy]);

  useEffect(() => {
    const sent = done[0];
    if (!sent) return;
    const id = sent.undo_attachment;
    if (id) {
      toastUndo(sent.message, () => fetch(`/api/attachments/${id}/undo`, { method: "POST" }), {
        done: `${sent.added} was taken off the page.`,
        fallback: "Couldn't take the file back. Look in the page's attachments.",
      });
    } else toast("ok", sent.message);
    live.current.onPlaced();
  }, [done]);

  // The zone takes a paste inside the card. Someone who comes from the chat and presses Ctrl+V has not clicked
  // into it, so the rest of the page counts too, except where they type and wherever the paste was already taken.
  const takeNow = useRef(take);
  takeNow.current = take;
  useEffect(() => {
    if (busy) return;
    const onPaste = (e: ClipboardEvent) => {
      const at = e.target instanceof Element ? e.target : null;
      if (e.defaultPrevented || overlayOpen() || at?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
      const pasted = filesFromPaste(e.clipboardData);
      if (!pasted.length) return;
      e.preventDefault();
      takeNow.current(pasted);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [busy]);

  // The desk's service status alerts stand in the same corner: they sit above
  // the tray by the height it takes (StatusPopups reads --waiting-file-tray).
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--waiting-file-tray", `calc(${el.offsetHeight}px + 0.5rem)`);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => {
      seen.disconnect();
      root.style.removeProperty("--waiting-file-tray");
    };
  }, []);

  return (
    <section
      ref={card}
      aria-label="Claude is waiting for a file"
      data-testid="waiting-file"
      {...intake.zone}
      className="fixed inset-x-3 bottom-3 z-40 rounded-xl border border-compass-300 bg-surface p-4 text-sm shadow-modal dark:border-compass-500 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-96 print:hidden"
    >
      <DropVeil over={intake.over} label="Drop to add" />
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-compass-600" aria-hidden />
        <h2 className="min-w-0 flex-1 text-sm font-semibold text-slate-900">Claude is waiting for a file</h2>
        <button type="button" onClick={onDismiss} disabled={busy} data-tt="Dismiss" aria-label={`Dismiss: ${nameOf(w)}, for ${w.target}`} className={iconButtonClass("quiet", "sm", "-mr-1.5 -mt-1")}>
          <X aria-hidden />
        </button>
      </div>
      <p className="mt-1 break-words text-slate-700">
        <span className="font-medium text-slate-900">{nameOf(w)}</span>, for{" "}
        <Link href={w.target_url} className="link">
          {w.target}
        </Link>
      </p>
      {w.note && <p className="mt-1 line-clamp-3 break-words text-xs text-slate-500">With: “{w.note}”</p>}
      {!busy && (
        <div className="mt-3 rounded-lg border-2 border-dashed border-compass-300 bg-compass-50 px-3 py-5 text-center dark:border-compass-500">
          <FileUp className="mx-auto h-5 w-5 text-compass-600" aria-hidden />
          <p className="mt-1.5 text-slate-700">
            <span className="pointer-coarse:hidden">Drop it here, or paste it</span>
            <span className="hidden pointer-coarse:inline">Up to {w.max_mb} MB</span>
          </p>
          <button type="button" onClick={() => picker.current?.click()} className={buttonClass("secondary", "sm", "mt-2.5")}>
            Choose a file
          </button>
        </div>
      )}
      <input
        ref={picker}
        type="file"
        className="hidden"
        onChange={(e) => {
          take(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <FileChips files={files} label="The file Claude asked for" className="mt-3" />
      <p className="mt-2 text-xs text-slate-500">
        {w.outcome} {closesIn(w.expires_at)}.{more > 0 && ` ${more} more after this one.`}
      </p>
    </section>
  );
}
