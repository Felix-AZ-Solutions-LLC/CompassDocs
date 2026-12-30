"use client";

// The reply box's toolbar (1.29.8): bold, italic, a list, a link, files, and
// Preview at the end. The buttons write Markdown (./format); Ctrl/⌘+B and
// Ctrl/⌘+I do the same from the keyboard. Preview (./ReplyPreview) shows what
// the customer gets.

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Bold, Italic, Link2, List } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { Field, TextInput } from "@/components/form";
import { Popover } from "@/components/Popover";
import { insertLink, linkAddress, toggleList, toggleMark, type Edit } from "./format";

export type Formatter = "bold" | "italic" | "list";

/** Run one of them on the box: its text, then the selection as it was. */
export function applyFormat(area: HTMLTextAreaElement | null, f: Formatter | ((e: Edit) => Edit), change: (v: string) => void): void {
  if (!area || area.readOnly || area.disabled) return;
  const now = { text: area.value, start: area.selectionStart, end: area.selectionEnd };
  const r = typeof f === "function" ? f(now) : f === "list" ? toggleList(now) : toggleMark(now, f === "bold" ? "**" : "_");
  if (r.text.length > area.maxLength && area.maxLength > 0) return;
  change(r.text);
  requestAnimationFrame(() => {
    area.focus();
    area.setSelectionRange(r.start, r.end);
  });
}

export function FormatBar({
  area,
  change,
  disabled,
  attach,
  onPreview,
  canPreview = false,
}: {
  area: RefObject<HTMLTextAreaElement | null>;
  change: (v: string) => void;
  disabled: boolean;
  attach?: ReactNode;
  /** Left out where the preview is on the page already (an announcement). */
  onPreview?: () => void;
  canPreview?: boolean;
}) {
  const btn = (f: Formatter, label: string, icon: ReactNode, keys?: string) => (
    <button
      type="button"
      // Keeps the selection in the box.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => applyFormat(area.current, f, change)}
      disabled={disabled}
      aria-label={label}
      aria-keyshortcuts={keys && `Control+${keys} Meta+${keys}`}
      data-tt={keys ? `${label} (Ctrl+${keys})` : label}
      className={iconButtonClass("quiet", "sm")}
    >
      {icon}
    </button>
  );
  return (
    <div role="group" aria-label="Formatting" className="flex items-center gap-0.5 border-b border-slate-100 px-2 py-1" data-testid="format-bar">
      {btn("bold", "Bold", <Bold aria-hidden />, "B")}
      {btn("italic", "Italic", <Italic aria-hidden />, "I")}
      {btn("list", "List", <List aria-hidden />)}
      <LinkButton area={area} change={change} disabled={disabled} />
      {attach}
      {onPreview && (
        <button type="button" className="link ml-auto px-1 py-1 text-xs font-medium disabled:opacity-50" onClick={onPreview} disabled={!canPreview}>
          Preview
        </button>
      )}
    </div>
  );
}

function LinkButton({ area, change, disabled }: { area: RefObject<HTMLTextAreaElement | null>; change: (v: string) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const at = useRef({ start: 0, end: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  function show() {
    const el = area.current;
    if (!el) return;
    at.current = { start: el.selectionStart, end: el.selectionEnd };
    const picked = el.value.slice(at.current.start, at.current.end).trim();
    const url = linkAddress(picked);
    setAddress(url && /^(https?:|mailto:|www\.)/i.test(picked) ? picked : "");
    setLabel(url ? "" : picked);
    setError("");
    setOpen(true);
  }
  function insert() {
    const url = linkAddress(address);
    if (!url) return setError("Type a web address or an email address.");
    setOpen(false);
    applyFormat(area.current, (e) => insertLink({ ...e, ...at.current }, url, label), change);
  }
  return (
    <span className="relative inline-flex">
      <button ref={btn} type="button" onClick={() => (open ? setOpen(false) : show())} disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-label="Link" data-tt="Link" className={iconButtonClass("quiet", "sm")}>
        <Link2 aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="dialog" label="Add a link" width="w-72">
        {/* Not a form: the box may sit in one, and Enter here only adds the link. */}
        <div
          className="space-y-3 p-2"
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.stopPropagation();
            insert();
          }}
        >
          <Field label="Address" error={error || undefined}>
            <TextInput autoFocus value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://" inputMode="url" maxLength={2000} />
          </Field>
          <Field label="Words to show (optional)">
            <TextInput value={label} onChange={(e) => setLabel(e.target.value)} maxLength={300} />
          </Field>
          <div className="flex justify-end">
            <Button size="sm" onClick={insert}>
              Add link
            </Button>
          </div>
        </div>
      </Popover>
    </span>
  );
}
