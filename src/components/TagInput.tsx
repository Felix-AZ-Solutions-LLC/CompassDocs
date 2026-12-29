"use client";

// Tags as they are typed (1.29.4; STYLEGUIDE §Tags). Still one text field,
// "deploy, ci-cd, release", with the tags other documents already use under
// it, the most used first, so one thing gets one name. A new tag is as
// welcome as ever, and the line under the field says that it is new.
//
// The list holds only tags from documents this person can open
// (/api/tags). When it can't be loaded the field is a plain text field.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TextInput } from "@/components/form";
import { newTags, placeTag, suggestTags, type KnownTag } from "@/lib/tag-suggest";

export function TagInput({
  value,
  onChange,
  placeholder = "deploy, ci-cd, release",
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const [known, setKnown] = useState<{ tags: KnownTag[]; complete: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [caret, setCaret] = useState(0);
  /** -1: nothing chosen, so Enter and Tab are the field's own. */
  const [cursor, setCursor] = useState(-1);
  const [typing, setTyping] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nextCaret = useRef<number | null>(null);
  const asked = useRef(false);
  const id = useId();

  function load() {
    if (asked.current) return;
    asked.current = true;
    fetch("/api/tags")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setKnown({ tags: d.tags as KnownTag[], complete: d.complete === true }))
      .catch(() => {
        asked.current = false;
      });
  }

  const found = useMemo(() => (open && known ? suggestTags(known.tags, value, caret) : []), [open, known, value, caret]);
  const shown = open && found.length > 0;
  const at = Math.min(cursor, found.length - 1);

  useLayoutEffect(() => {
    if (nextCaret.current === null) return;
    input.current?.setSelectionRange(nextCaret.current, nextCaret.current);
    nextCaret.current = null;
  });
  useEffect(() => {
    if (shown && at >= 0) document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: "nearest" });
  }, [shown, at, id]);

  function pick(tag: string) {
    const next = placeTag(value, caret, tag);
    nextCaret.current = next.caret;
    setCaret(next.caret);
    setCursor(-1);
    onChange(next.value);
  }

  // What is new, once the word is finished: not while it is being typed.
  const fresh = known?.complete && !typing ? newTags(known.tags, value) : [];

  return (
    <span className="relative block">
      <TextInput
        ref={input}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
        autoComplete="off"
        onFocus={(e) => {
          load();
          setCaret(e.target.selectionStart ?? value.length);
        }}
        onChange={(e) => {
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setOpen(true);
          setTyping(true);
          setCursor(-1);
          onChange(e.target.value);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? value.length)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setTyping(false);
          setCursor(-1);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) setOpen(true);
            else if (found.length) setCursor((at + 1) % found.length);
          } else if (!shown) return;
          else if (e.key === "ArrowUp") {
            e.preventDefault();
            setCursor(at <= 0 ? found.length - 1 : at - 1);
          } else if ((e.key === "Enter" || e.key === "Tab") && at >= 0) {
            e.preventDefault();
            pick(found[at].tag);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {shown && (
        <ul
          id={id}
          role="listbox"
          aria-label="Tags in use"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-surface py-1 shadow-float"
        >
          {found.map((t, i) => (
            <li
              key={t.tag}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(t.tag);
              }}
              onMouseMove={() => setCursor(i)}
              className={`flex cursor-pointer items-baseline justify-between gap-2 px-3 py-1.5 text-sm ${i === at ? "bg-compass-50 text-compass-700" : "text-slate-700"}`}
            >
              <span className="truncate">{t.tag}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-500">
                {t.count} <span className="sr-only">{t.count === 1 ? "document" : "documents"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {fresh.length > 0 && (
        <span role="status" className="mt-1 block text-xs text-slate-500">
          {fresh.length === 1 ? `“${fresh[0]}” is a new tag.` : `New tags: ${fresh.join(", ")}.`}
        </span>
      )}
    </span>
  );
}
