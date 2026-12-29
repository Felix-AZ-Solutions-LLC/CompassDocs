"use client";

// The bar above a table while rows are checked (STYLEGUIDE §Tables, "A bulk
// bar"): how many, a way out, then the actions. The rows are a table's own
// business; this is the shell and its button, so every bar reads the same.

import type { ReactNode } from "react";
import { Button } from "./Button";
import { Tooltip } from "./Tooltip";

export function BulkBar({
  label,
  count,
  busy = false,
  note,
  onClear,
  children,
}: {
  /** The region's name: "Selected documents". */
  label: string;
  count: number;
  busy?: boolean;
  /** Beside the count: "Select all 312". */
  note?: ReactNode;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-compass-200 bg-compass-50/70 px-3 py-2 print:hidden"
    >
      <span className="text-sm font-semibold text-compass-ink-strong">{count.toLocaleString("en-US")} selected</span>
      {note}
      <Button variant="ghost" size="sm" onClick={onClear} disabled={busy}>
        Clear selection
      </Button>
      <span className="mx-1 h-4 w-px bg-compass-200" aria-hidden />
      {children}
    </div>
  );
}

/** One action of the bar; past `cap` rows it is disabled and says so. */
export function BulkButton({
  icon,
  children,
  busy,
  over,
  danger = false,
  disabled = false,
  onClick,
}: {
  icon?: ReactNode;
  children: ReactNode;
  busy?: boolean;
  /** Why it can't take this many ("Up to 200 documents at a time."), or nothing. */
  over?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const button = (
    <Button variant={danger ? "danger" : "secondary"} size="sm" icon={icon} busy={busy} disabled={disabled || !!over} onClick={onClick}>
      {children}
    </Button>
  );
  return over ? <Tooltip label={over}>{button}</Tooltip> : button;
}
