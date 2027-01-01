"use client";

// The four looks of a space's front page as small drawings of themselves
// (1.37.0): in the space's settings, and behind "Front page style…" on the
// page. Radio cards, as DarkStylePicker's and LogoLookPicker's; the drawings
// are the theme's own colors, so they are right in light, dark and any accent.

import { useId } from "react";
import { FRONT_STYLE_LABEL, FRONT_STYLES, type FrontStyle } from "@/lib/space-front-shared";

const WORDS = "block h-1 rounded-full";
const TILES = (
  <span className="grid grid-cols-4 gap-1">
    {[0, 1, 2, 3].map((i) => (
      <span key={i} className="h-5 rounded-sm border border-slate-200 bg-surface" />
    ))}
  </span>
);
const LINES = (
  <span className="grid grid-cols-3 gap-2">
    {[0, 1, 2].map((i) => (
      <span key={i} className="space-y-1">
        <span className={`${WORDS} w-full bg-slate-300`} />
        <span className={`${WORDS} w-3/4 bg-slate-200`} />
      </span>
    ))}
  </span>
);
const FIND = "block h-2.5 rounded-sm border border-slate-200 bg-surface";

const DRAWN: Record<FrontStyle, React.ReactNode> = {
  blue: (
    <span className="flex h-full flex-col gap-1.5 p-2">
      <span className="block space-y-1 rounded-md bg-compass-800 p-2">
        <span className={`${WORDS} w-1/3 bg-current text-white`} />
        <span className={`${WORDS} w-1/2 bg-white/60`} />
        <span className="block h-2.5 w-2/3 rounded-sm bg-surface" />
      </span>
      {TILES}
      {LINES}
    </span>
  ),
  open: (
    <span className="flex h-full flex-col gap-1.5 p-2">
      <span className="flex flex-col items-center gap-1 pb-0.5">
        <span className="h-2.5 w-2.5 rounded-sm bg-compass-100" />
        <span className={`${WORDS} w-1/3 bg-slate-700`} />
        <span className={`${FIND} w-3/5`} />
      </span>
      {TILES}
      {LINES}
    </span>
  ),
  soft: (
    <span className="relative flex h-full flex-col gap-1.5 p-2">
      <span className="absolute inset-x-0 top-0 h-11 bg-compass-100" />
      <span className="relative block space-y-1 pb-0.5">
        <span className={`${WORDS} w-1/3 bg-slate-700`} />
        <span className={`${WORDS} w-1/2 bg-slate-400`} />
        <span className={`${FIND} w-2/3`} />
      </span>
      <span className="relative">{TILES}</span>
      {LINES}
    </span>
  ),
  halves: (
    <span className="flex h-full flex-col gap-2 p-2">
      <span className="grid h-14 grid-cols-[5fr_4fr] overflow-hidden rounded-md border border-slate-200 bg-surface">
        <span className="flex flex-col justify-center gap-1 p-1.5">
          <span className={`${WORDS} w-1/2 bg-slate-700`} />
          <span className={`${WORDS} w-3/4 bg-slate-300`} />
          <span className={`${FIND} w-full`} />
        </span>
        <span className="flex flex-col justify-center gap-1.5 bg-compass-50 p-1.5">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`${WORDS} w-3/4 bg-compass-300`} />
          ))}
        </span>
      </span>
      {LINES}
    </span>
  ),
};

export function FrontStylePicker({ value, onChange, labelledBy }: { value: FrontStyle; onChange: (next: FrontStyle) => void; /** The id of the words over it. */ labelledBy: string }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="@container">
      <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        {FRONT_STYLES.map((style) => {
          const checked = style === value;
          const rid = `${id}-${style}`;
          return (
            // The whole card takes a click, the drawing included.
            <div
              key={style}
              data-front-style={style}
              onClick={(e) => {
                if (!checked && !(e.target as HTMLElement).closest("label, input")) onChange(style);
              }}
              className={`flex flex-col gap-2 rounded-lg border p-2 transition ${checked ? "border-compass-300 bg-compass-50/60 dark:border-compass-500" : "cursor-pointer border-slate-200 bg-surface hover:bg-slate-50"}`}
            >
              <span aria-hidden className="block h-24 overflow-hidden rounded-md border border-slate-200 bg-canvas">
                {DRAWN[style]}
              </span>
              <span className="flex items-center gap-2 pointer-coarse:min-h-8">
                <input type="radio" id={rid} name={id} value={style} checked={checked} onChange={() => onChange(style)} className="h-4 w-4 shrink-0" />
                <label htmlFor={rid} className="cursor-pointer text-sm font-medium text-slate-800">
                  {FRONT_STYLE_LABEL[style]}
                </label>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
