"use client";

// The files on something being written (1.29.0, "Paste, drop, see";
// STYLEGUIDE §Attaching files): each with its own thumbnail, progress and
// error, so one bad file never stops the rest.
//
//   Uploaded as they arrive (the desk, Get help, a document):
//     const files = useFileList({ max: 10, send: (file, on) => … });
//     files.busy   an upload is under way     files.done   what the server answered, in order
//   Held until Send (the customer portal): no `send`; files.done are the Files.
//
// Draw them with <FileChips files={files} />, take them with useFileIntake
// and <AttachFilesButton>.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isPicture, spreadProgress } from "@/lib/incoming-files";

/** Uploads at a time. */
const AT_ONCE = 3;

export type SendResult<T> = { ok: true; value: T } | { ok: false; error: string; /** Trying the same file again may work. */ again?: boolean };

export interface FileItem<T> {
  key: string;
  name: string;
  size: number;
  type: string;
  state: "waiting" | "sending" | "done" | "error";
  /** 0 to 100 while it goes up; undefined when that isn't known. */
  percent?: number;
  error?: string;
  again?: boolean;
  /** A picture's thumbnail: an object URL, or where the server serves it. */
  preview?: string;
  value?: T;
  file?: File;
}

export interface Files<T> {
  items: FileItem<T>[];
  /** Something is still going up. */
  busy: boolean;
  done: T[];
  /** What belongs to no single file ("Up to 10 files on one message."). */
  notice: string;
  /** No more fit. */
  full: boolean;
  add: (files: Iterable<File> | ArrayLike<File> | null) => void;
  addFolders: () => void;
  /** Files the server already has (sentItem), added to the ones here: a Claude draft's (1.29.1). */
  place: (sent: FileItem<T>[]) => void;
  remove: (key: string) => void;
  retry: (key: string) => void;
  clear: () => void;
  /** Held files going up in one request: how many of its bytes are sent (null: it ended). */
  progress: (loaded: number | null, total?: number) => void;
}

let seq = 0;
const newKey = () => `f${++seq}`;

/** A file the server already has (a reply handed over from another window). */
export function sentItem<T>(value: T, f: { name: string; size: number; type: string; preview?: string }): FileItem<T> {
  return { key: newKey(), state: "done", value, ...f };
}

export function useFileList<T = File>({
  max,
  tooMany = `Up to ${max} files on one message.`,
  check,
  send,
  initial,
}: {
  max: number;
  /** What to say when more than `max` are added. */
  tooMany?: string;
  /** Refuse a file before it goes anywhere (its size): the sentence, or null. */
  check?: (file: File) => string | null;
  send?: (file: File, onPercent: (percent: number) => void, signal: AbortSignal) => Promise<SendResult<T>>;
  initial?: () => FileItem<T>[];
}): Files<T> {
  const [items, setItems] = useState<FileItem<T>[]>(() => initial?.() ?? []);
  const [notice, setNotice] = useState("");
  // The list as it is now, for the uploads under way (state lands a render later).
  const now = useRef(items);
  const stops = useRef(new Map<string, AbortController>());
  const live = useRef({ check, send, max, tooMany });
  live.current = { check, send, max, tooMany };

  const commit = useCallback((next: FileItem<T>[]) => {
    now.current = next;
    setItems(next);
  }, []);
  const patch = useCallback((key: string, p: Partial<FileItem<T>>) => commit(now.current.map((x) => (x.key === key ? { ...x, ...p } : x))), [commit]);

  const pump = useCallback(() => {
    const go = live.current.send;
    if (!go) return;
    for (const item of now.current) {
      if (stops.current.size >= AT_ONCE) return;
      if (item.state !== "waiting" || !item.file) continue;
      const stop = new AbortController();
      stops.current.set(item.key, stop);
      patch(item.key, { state: "sending" });
      const still = () => stops.current.get(item.key) === stop;
      go(item.file, (percent) => still() && patch(item.key, { percent }), stop.signal)
        .catch((): SendResult<T> => ({ ok: false, error: `Couldn't attach “${item.name}”.`, again: true }))
        .then((r) => {
          // Removed, or the whole list cleared (another ticket), while it went up: it belongs nowhere now.
          if (!still()) return;
          stops.current.delete(item.key);
          patch(item.key, r.ok ? { state: "done", value: r.value, percent: undefined, file: undefined } : { state: "error", error: r.error, again: r.again, percent: undefined });
          pump();
        });
    }
  }, [patch]);

  const drop = useCallback((gone: FileItem<T>[]) => {
    for (const x of gone) {
      stops.current.get(x.key)?.abort();
      stops.current.delete(x.key);
      if (x.preview?.startsWith("blob:")) URL.revokeObjectURL(x.preview);
    }
  }, []);

  const add = useCallback(
    (list: Iterable<File> | ArrayLike<File> | null) => {
      if (!list) return;
      const { check: refuse, send: go, max: most, tooMany: sentence } = live.current;
      setNotice("");
      let room = most - now.current.filter((x) => x.state !== "error").length;
      const next: FileItem<T>[] = [];
      for (const file of Array.from(list as ArrayLike<File>)) {
        const about = { key: newKey(), name: file.name, size: file.size, type: file.type };
        const problem = refuse?.(file) ?? null;
        if (problem) {
          next.push({ ...about, state: "error", error: problem });
          continue;
        }
        if (room <= 0) {
          setNotice(sentence);
          break;
        }
        room--;
        const preview = isPicture(file.type) && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : undefined;
        next.push(go ? { ...about, state: "waiting", file, preview } : { ...about, state: "done", file, value: file as unknown as T, preview });
      }
      // A file that was refused makes way for the next try; one that only failed to go up stays, to try again.
      const stays = (x: FileItem<T>) => x.state !== "error" || !!x.again;
      drop(now.current.filter((x) => !stays(x)));
      commit([...now.current.filter(stays), ...next]);
      pump();
    },
    [commit, drop, pump]
  );

  const place = useCallback(
    (sent: FileItem<T>[]) => {
      if (!sent.length) return;
      const room = Math.max(0, live.current.max - now.current.filter((x) => x.state !== "error").length);
      if (sent.length > room) setNotice(live.current.tooMany);
      commit([...now.current, ...sent.slice(0, room)]);
    },
    [commit]
  );

  const remove = useCallback(
    (key: string) => {
      drop(now.current.filter((x) => x.key === key));
      commit(now.current.filter((x) => x.key !== key));
      setNotice("");
      pump();
    },
    [commit, drop, pump]
  );
  const clear = useCallback(() => {
    setNotice("");
    if (!now.current.length) return;
    drop(now.current);
    commit([]);
  }, [commit, drop]);
  const retry = useCallback(
    (key: string) => {
      patch(key, { state: "waiting", error: undefined });
      pump();
    },
    [patch, pump]
  );
  const progress = useCallback(
    (loaded: number | null, total = 0) => {
      const held = now.current.filter((x) => x.state === "done");
      const each = loaded === null ? [] : spreadProgress(held.map((x) => x.size), loaded, total);
      commit(now.current.map((x) => ({ ...x, percent: loaded === null || !held.includes(x) ? undefined : each[held.indexOf(x)] })));
    },
    [commit]
  );

  // The page goes: uploads stop and the thumbnails' memory is given back.
  useEffect(() => {
    const running = stops.current;
    return () => {
      for (const s of running.values()) s.abort();
      running.clear();
      for (const x of now.current) if (x.preview?.startsWith("blob:")) URL.revokeObjectURL(x.preview);
    };
  }, []);

  // The same array while the same files are done, so an effect on it doesn't run at every percent.
  const last = useRef<T[]>([]);
  const done = useMemo(() => {
    const next = items.flatMap((x) => (x.state === "done" ? [x.value as T] : []));
    if (next.length !== last.current.length || next.some((v, i) => v !== last.current[i])) last.current = next;
    return last.current;
  }, [items]);

  return {
    items,
    busy: items.some((x) => x.state === "waiting" || x.state === "sending"),
    done,
    notice,
    full: items.filter((x) => x.state !== "error").length >= max,
    add,
    addFolders: useCallback(() => setNotice("A folder can't be attached. Add its files instead."), []),
    place,
    remove,
    retry,
    clear,
    progress,
  };
}
