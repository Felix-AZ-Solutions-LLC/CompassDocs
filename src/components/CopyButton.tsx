"use client";

// The one copy-to-clipboard control (STYLEGUIDE §Feedback): Copy → Copied
// with a check, announced to readers, back to Copy after two seconds.
// Nine hand-rolled versions used to differ in label, icon and whether
// anyone was told it worked.

import { useEffect, useRef, useState } from "react";
import { Check, Copy, type LucideIcon } from "lucide-react";
import { buttonClass, iconButtonClass, type ButtonSize, type ButtonVariant } from "./Button";

/** Put it on the clipboard; the selection fallback is for older browsers and insecure addresses. */
export async function copyText(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  variant = "secondary",
  size = "sm",
  iconOnly = false,
  labelClass,
  className = "",
  icon = Copy,
  onCopied,
}: {
  /** The text to copy, or a function that produces it on click. */
  text: string | (() => string);
  label?: string;
  copiedLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon only (a quiet 28px box, or a bordered 36px one at size "md"); the label becomes the tooltip and name. */
  iconOnly?: boolean;
  /** For the words beside the icon, such as "max-sm:sr-only" where a phone has no room for them. */
  labelClass?: string;
  className?: string;
  /** What it shows until it is copied: Link2 where it copies an address. */
  icon?: LucideIcon;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    await copyText(typeof text === "function" ? text() : text);
    setCopied(true);
    onCopied?.();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  const glyph = size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";
  const Icon = copied ? Check : icon;
  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={copy}
        data-tt={copied ? copiedLabel : label}
        aria-label={copied ? copiedLabel : label}
        className={
          size === "md"
            ? iconButtonClass("bordered", "md", className)
            : `inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 ${className}`.trim()
        }
      >
        <Icon className={glyph} aria-hidden />
        <span className="sr-only" aria-live="polite">{copied ? copiedLabel : ""}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={copy} className={buttonClass(variant, size, className)}>
      <Icon className={glyph} aria-hidden />
      <span aria-live="polite" className={labelClass}>
        {copied ? copiedLabel : label}
      </span>
    </button>
  );
}
