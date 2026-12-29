"use client";

// Files put into a text (1.29.4, "Drop any files into the text"; STYLEGUIDE
// §Attaching files). Each goes up on its own (components/files), and when it
// is there it lands where it was dropped, however much was typed meanwhile:
// a picture shows, anything else becomes a link. The places outlive the
// editor: a file that finishes after the person went to the Markdown tab goes
// in there, at the end of the text, rather than nowhere.

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useFileList, type Files, type SendResult } from "@/components/files/use-file-list";

export interface AddedFile {
  url: string;
  name: string;
  /** The browser can show it in the text (never svg: it can carry script). */
  picture: boolean;
}

/** What puts a file into the text shown now. */
export interface TextTarget {
  /** `at` null: where the caret is, or the end. `others` are the places still waiting, to be moved along. */
  insert: (at: number | null, file: AddedFile, order: number) => void;
}

interface Place {
  target: TextTarget | null;
  at: number | null;
  order: number;
}

export interface TextFiles {
  files: Files<AddedFile>;
  add: (files: File[], at: number | null) => void;
  /** The editor on screen says it takes files now; returns its goodbye. */
  bind: (target: TextTarget) => () => void;
  /** The text changed: every waiting place moves. `order` says whose place it is. */
  move: (target: TextTarget, map: (at: number, order: number) => number) => void;
}

export type SendFile = (file: File, onPercent: (percent: number) => void, signal: AbortSignal) => Promise<SendResult<AddedFile>>;

/** Past any text: a target puts it at the end. */
const END = Number.MAX_SAFE_INTEGER;

/** A done file stays among the chips this long, so its end is seen (and read out). */
const LINGER_MS = 1_500;

export function useTextFiles({
  check,
  send,
  onNowhere,
}: {
  check?: (file: File) => string | null;
  send: SendFile;
  /** No editor is on screen: put it at the end of the text. */
  onNowhere?: (file: AddedFile) => void;
}): TextFiles {
  const places = useRef(new Map<File, Place>());
  const target = useRef<TextTarget | null>(null);
  const order = useRef(0);
  const live = useRef({ onNowhere });
  live.current = { onNowhere };

  const files = useFileList<AddedFile>({
    max: 20,
    tooMany: "Add up to 20 files at a time.",
    check,
    send: async (file, onPercent, signal) => {
      const r = await send(file, onPercent, signal);
      if (!r.ok || signal.aborted) return r;
      const place = places.current.get(file);
      places.current.delete(file);
      const now = target.current;
      // Another editor is on screen than the one it was dropped in: the end of the text.
      if (now) now.insert(place && place.target !== now ? END : (place?.at ?? null), r.value, place?.order ?? 0);
      else live.current.onNowhere?.(r.value);
      return r;
    },
  });

  const { add: queue, items, remove } = files;
  useEffect(() => {
    const done = items.filter((x) => x.state === "done");
    if (!done.length) return;
    const t = setTimeout(() => done.forEach((x) => remove(x.key)), LINGER_MS);
    return () => clearTimeout(t);
  }, [items, remove]);

  const add = useCallback(
    (list: File[], at: number | null) => {
      for (const f of list) places.current.set(f, { target: target.current, at, order: ++order.current });
      queue(list);
    },
    [queue]
  );
  const bind = useCallback((t: TextTarget) => {
    target.current = t;
    return () => {
      if (target.current === t) target.current = null;
    };
  }, []);
  const move = useCallback((t: TextTarget, map: (at: number, order: number) => number) => {
    for (const p of places.current.values()) if (p.target === t && p.at !== null) p.at = map(p.at, p.order);
  }, []);

  return useMemo(() => ({ files, add, bind, move }), [files, add, bind, move]);
}
