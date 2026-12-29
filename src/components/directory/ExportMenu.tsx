"use client";

// The Directory's Export menu (1.29.12): this list as PDF, Excel or contacts, then the layouts an administrator
// saved, which are always the whole directory.

import { useRef, useState } from "react";
import { ChevronDown, Contact, Download, FileText, LayoutGrid, Link2, Printer, Table2 } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { MenuItem, MenuSeparator, Popover } from "@/components/Popover";
import { ExportLinkDialog } from "./ExportLinkDialog";

export interface ExportPresetSummary {
  id: string;
  name: string;
  is_default: boolean;
  /** "cards" for a who's who; the menu says so. */
  layout?: "table" | "cards";
  /** Set when the preset makes a zip with one file per value. */
  split_by?: string;
}
export type ExportFormat = "pdf" | "csv" | "vcf";

/** The trailing file type on a row, right-aligned inside its truncating label. */
const kind = "float-right ml-2 text-2xs font-semibold uppercase tracking-wider text-slate-500";
const heading = "px-2 pb-1 pt-1.5 text-xs font-semibold text-slate-500";

export function ExportMenu({
  count,
  narrowed,
  busy,
  presets,
  officeInfo,
  onOfficeInfo,
  onList,
  onPreset,
  linkOrigin,
}: {
  /** People on the list as it is. */
  count: number;
  /** A search or a filter leaves some out: say that a saved layout doesn't. */
  narrowed: boolean;
  busy: boolean;
  presets: ExportPresetSummary[];
  officeInfo: boolean;
  onOfficeInfo: (on: boolean) => void;
  onList: (format: ExportFormat) => void;
  onPreset: (id: string) => void;
  linkOrigin?: string;
}) {
  const [open, setOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const run = (f: () => void) => () => {
    btn.current?.focus();
    setOpen(false);
    f();
  };
  return (
    <div className="relative">
      <button ref={btn} type="button" onClick={() => setOpen((o) => !o)} className={buttonClass("secondary", "md", "px-3!")} aria-expanded={open} aria-haspopup="menu" disabled={busy}>
        <Download className="h-4 w-4" aria-hidden /> {busy ? "Exporting…" : "Export"} <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="menu" label="Export" align="end" width="w-72">
        <div role="group" aria-label="This list">
          <p className={heading} aria-hidden>This list ({count} {count === 1 ? "person" : "people"})</p>
          <MenuItem icon={<FileText />} disabled={!count} onClick={run(() => onList("pdf"))}>This list as PDF<span className={kind}>PDF</span></MenuItem>
          <MenuItem icon={<Table2 />} disabled={!count} onClick={run(() => onList("csv"))}>This list for Excel<span className={kind}>CSV</span></MenuItem>
          <MenuItem icon={<Contact />} disabled={!count} onClick={run(() => onList("vcf"))}>This list as contacts<span className={kind}>VCF</span></MenuItem>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={officeInfo}
            onClick={() => onOfficeInfo(!officeInfo)}
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <input type="checkbox" checked={officeInfo} readOnly tabIndex={-1} aria-hidden className="pointer-events-none h-3.5 w-3.5 accent-compass-600" />
            <span className="flex-1">Office information in the PDF</span>
          </button>
        </div>
        {presets.length > 0 && (
          <div role="group" aria-label="Saved layouts">
            <MenuSeparator />
            <p className={heading} aria-hidden>Saved layouts{narrowed && <span className="font-normal"> · everyone, not only this list</span>}</p>
            {presets.map((pr) => (
              <MenuItem
                key={pr.id}
                icon={pr.layout === "cards" ? <LayoutGrid /> : <FileText />}
                onClick={run(() => onPreset(pr.id))}
                data-tt={pr.split_by ? "A zip with one PDF per value" : pr.layout === "cards" ? "Photo cards" : undefined}
              >
                {pr.name}
                <span className={kind}>{pr.split_by ? "ZIP" : "PDF"}</span>
              </MenuItem>
            ))}
          </div>
        )}
        <MenuSeparator />
        <MenuItem icon={<Link2 />} onClick={run(() => setLinkOpen(true))} data-tt="For an email or an intranet page: whoever opens it signs in and gets their own copy" data-tt-wrap="">
          Copy download link…
        </MenuItem>
        <MenuItem icon={<Printer />} onClick={run(() => window.print())}>Print…</MenuItem>
      </Popover>
      <ExportLinkDialog open={linkOpen} onClose={() => setLinkOpen(false)} presets={presets} linkOrigin={linkOrigin} />
    </div>
  );
}
