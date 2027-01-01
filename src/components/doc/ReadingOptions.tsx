"use client";

// "Aa" on a document (1.37.0): the size of the text and the width of the
// sheet, for every document this person reads, kept on their account
// (lib/reading-prefs). The same button is in the row above the sheet and in
// the bar at the bottom (ReadingBar). On a phone the sheet is as wide as the
// screen, so there it offers the size alone.

import { useRef, useState } from "react";
import { ALargeSmall } from "lucide-react";
import { SubHeading } from "@/components/Heading";
import { useReading } from "@/components/PageWidth";
import { Popover } from "@/components/Popover";
import { Segmented, type SegmentedOption } from "@/components/Segmented";
import type { ReadSize, ReadWidth } from "@/lib/reading-prefs";

const SIZES: SegmentedOption<ReadSize>[] = [
  { value: "small", label: "Small" },
  { value: "normal", label: "Normal" },
  { value: "large", label: "Large" },
];
const WIDTHS: SegmentedOption<ReadWidth>[] = [
  { value: "normal", label: "Normal" },
  { value: "wide", label: "Wide" },
  { value: "full", label: "Full" },
];

export const READING_OPTIONS = "Text size and width";
/** Over the bar at the bottom, in its middle: what its buttons open. */
export const OVER_THE_BAR = "left-1/2! right-auto! mb-2! -translate-x-1/2 rounded-xl!";

export function ReadingOptions({ className, up = false }: { className: string; /** It opens upwards: the bar at the bottom. */ up?: boolean }) {
  const { width, size, setReading } = useReading();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const both = (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={READING_OPTIONS}
        data-tt={open ? undefined : READING_OPTIONS}
        className={className}
      >
        <ALargeSmall aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} label={READING_OPTIONS} align="end" side={up ? "top" : "bottom"} width="w-64" padding="p-4" className={`flex flex-col gap-4 text-left text-slate-700 ${up ? OVER_THE_BAR : ""}`}>
        <div>
          <SubHeading className="mb-2">Text size</SubHeading>
          <Segmented label="Text size" options={SIZES} value={size} onChange={(s) => setReading({ size: s })} />
        </div>
        <div className="max-sm:hidden">
          <SubHeading className="mb-2">Width</SubHeading>
          <Segmented label="Width" options={WIDTHS} value={width} onChange={(w) => setReading({ width: w })} />
        </div>
      </Popover>
    </>
  );
  // What it opens hangs from its parent: this box, or the whole bar.
  return up ? both : <div className="relative">{both}</div>;
}
