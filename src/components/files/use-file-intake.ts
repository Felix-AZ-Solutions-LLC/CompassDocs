"use client";

// Paste and drag-and-drop of files onto one part of a page (1.29.0, "Paste,
// drop, see"; STYLEGUIDE §Attaching files). Spread `zone` on the element that
// takes them (a reply box's card, a form) and draw <DropVeil over={over} />
// inside it (the element is `relative`); what arrives goes to `onFiles`.
//
//   const intake = useFileIntake({ onFiles: files.add });
//   <form className="relative …" {...intake.zone}> <DropVeil over={intake.over} /> … </form>
//
// Text wins over a picture on the clipboard (lib/incoming-files). A file
// dropped beside the zone is ignored: the browser would otherwise open it in
// place of the page, and what was typed with it.

import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { carriesFiles, filesFromDrop, filesFromPaste } from "@/lib/incoming-files";

export interface FileIntake {
  /** Files are being dragged over the zone. */
  over: boolean;
  zone: {
    onPaste: (e: ClipboardEvent) => void;
    onDragEnter: (e: DragEvent) => void;
    onDragOver: (e: DragEvent) => void;
    onDragLeave: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
  };
}

/** Zones on the page: the guard against a stray drop is on while there is one. */
let zones = 0;
function guard(e: globalThis.DragEvent) {
  if (e.defaultPrevented || !carriesFiles(e.dataTransfer)) return;
  if ((e.target as Element | null)?.closest?.('input[type="file"]')) return;
  e.preventDefault();
  if (e.type === "dragover" && e.dataTransfer) e.dataTransfer.dropEffect = "none";
}

export function useFileIntake({
  onFiles,
  onFolders,
  disabled = false,
}: {
  onFiles: (files: File[]) => void;
  /** Folders were dropped: say that a folder can't be attached. */
  onFolders?: (count: number) => void;
  disabled?: boolean;
}): FileIntake {
  const [over, setOver] = useState(false);
  const live = useRef({ onFiles, onFolders });
  live.current = { onFiles, onFolders };

  useEffect(() => {
    if (zones++ === 0) {
      window.addEventListener("dragover", guard);
      window.addEventListener("drop", guard);
    }
    return () => {
      if (--zones === 0) {
        window.removeEventListener("dragover", guard);
        window.removeEventListener("drop", guard);
      }
    };
  }, []);
  useEffect(() => {
    if (disabled) setOver(false);
  }, [disabled]);

  // A dialog opened from inside the zone is not in it, though React's events pass through.
  const inside = (e: { currentTarget: EventTarget & Element; target: EventTarget }) => e.currentTarget.contains(e.target as Node);
  const takes = (e: DragEvent) => !disabled && inside(e) && carriesFiles(e.dataTransfer);

  return {
    over,
    zone: {
      onPaste(e) {
        if (disabled || e.defaultPrevented || !inside(e)) return;
        const files = filesFromPaste(e.clipboardData);
        if (!files.length) return;
        e.preventDefault();
        live.current.onFiles(files);
      },
      onDragEnter(e) {
        if (takes(e)) setOver(true);
      },
      onDragOver(e) {
        if (!takes(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!over) setOver(true);
      },
      onDragLeave(e) {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop(e) {
        setOver(false);
        if (!takes(e)) return;
        e.preventDefault();
        const { files, folders } = filesFromDrop(e.dataTransfer);
        if (files.length) live.current.onFiles(files);
        if (folders) live.current.onFolders?.(folders);
      },
    },
  };
}
