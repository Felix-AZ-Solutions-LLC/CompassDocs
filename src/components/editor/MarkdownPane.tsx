"use client";

// The Markdown tab: the document's text as it is stored. It takes the same
// files as the rich editor, at the place they are dropped (use-text-files).

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { mapOffset } from "@/lib/merge-text";
import { fileMarkdown } from "./place-file";
import type { TextFiles, TextTarget } from "./use-text-files";

export interface MarkdownPaneHandle {
  /** Put a block where the caret is, on lines of its own. */
  insert: (snippet: string) => void;
  pickFiles: () => void;
}

/** The character under the pointer; null where the browser can't say. */
function offsetAt(ta: HTMLTextAreaElement, x: number, y: number): number | null {
  const from = (document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }).caretPositionFromPoint?.(x, y);
  return from && from.offsetNode === ta ? from.offset : null;
}

/** A file's Markdown put into a line, apart from the word before it. */
export function fileInText(text: string, at: number, md: string, picture: boolean): { text: string; at: number; length: number } {
  const pos = Math.max(0, Math.min(at, text.length));
  const before = text.slice(0, pos);
  const put = `${before && !/\s$/.test(before) ? " " : ""}${md}${picture || /^\s/.test(text.slice(pos)) ? "" : " "}`;
  return { text: before + put + text.slice(pos), at: pos, length: put.length };
}

export function MarkdownPane({
  value,
  read,
  onChange,
  files,
  ref,
}: {
  value: string;
  /** The text as it is now, also between two renders. */
  read: () => string;
  onChange: (next: string) => void;
  files: TextFiles;
  ref?: Ref<MarkdownPaneHandle>;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const dropAt = useRef<number | null>(null);
  const target = useRef<TextTarget | null>(null);
  const live = useRef({ read, onChange });
  live.current = { read, onChange };

  // The pane grows with the document instead of scrolling inside a fixed
  // box: the page scrolls, as it does for rich text.
  useEffect(() => {
    const ta = area.current;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = `${ta.scrollHeight}px`;
  }, [value]);
  // A text put in from outside sends the caret to the end: it goes back to where it belongs.
  useLayoutEffect(() => {
    if (caret.current === null) return;
    area.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  const { bind, move } = files;
  useEffect(() => {
    const t: TextTarget = {
      insert: (at, file, order) => {
        const now = live.current.read();
        const ta = area.current;
        const sel = ta?.selectionEnd ?? now.length;
        const next = fileInText(now, at ?? sel, fileMarkdown(file), file.picture);
        // Several files at one place keep the order they came in.
        move(t, (p, o) => (p > next.at || (p === next.at && o > order) ? p + next.length : p));
        if (document.activeElement === ta) caret.current = sel >= next.at ? sel + next.length : sel;
        live.current.onChange(next.text);
      },
    };
    target.current = t;
    return bind(t);
  }, [bind, move]);

  const intake = useFileIntake({
    onFiles: (list) => {
      files.add(list, dropAt.current ?? area.current?.selectionEnd ?? null);
      dropAt.current = null;
    },
    onFolders: () => files.files.addFolders(),
  });

  useImperativeHandle(ref, () => ({
    insert(snippet) {
      const ta = area.current;
      const now = live.current.read();
      const start = ta?.selectionStart ?? now.length;
      const end = ta?.selectionEnd ?? start;
      const before = now.slice(0, start);
      const pad = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
      const next = `${before}${pad}${snippet}\n\n${now.slice(end)}`;
      caret.current = (before + pad + snippet).length;
      if (target.current) move(target.current, (p) => mapOffset(now, next, p));
      live.current.onChange(next);
      ta?.focus();
    },
    pickFiles: () => picker.current?.click(),
  }));

  return (
    <div className="relative" {...intake.zone}>
      <DropVeil over={intake.over} label="Drop where it should go" outline />
      <input
        ref={picker}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          files.add(Array.from(e.target.files ?? []), area.current?.selectionEnd ?? null);
          e.target.value = "";
        }}
      />
      <FileChips files={files.files} label="Files going into the text" className="mb-3 border-b border-slate-100 pb-2" />
      <textarea
        ref={area}
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          if (target.current) move(target.current, (p) => mapOffset(live.current.read(), next, p));
          onChange(next);
        }}
        // Runs before the zone's own handler, which only knows that files came.
        onDrop={(e) => {
          dropAt.current = offsetAt(e.currentTarget, e.clientX, e.clientY);
        }}
        aria-label="Document text in Markdown"
        placeholder="# Start writing…  (paste or drop files to add them)"
        data-markdown-text
        className="min-h-[22rem] w-full resize-none overflow-hidden font-mono text-sm text-slate-700 outline-hidden"
      />
    </div>
  );
}
