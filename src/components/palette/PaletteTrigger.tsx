"use client";

// The search box in the bar across the top (AppBar). A button, not an input:
// clicking it opens the palette overlay rather than typing in place, which is
// what makes search work identically from a click, a phone or the keyboard.
// On a phone it is its icon.

import { Search } from "lucide-react";
import { openPalette } from "./palette-store";
import { Kbd } from "./Kbd";

export function PaletteTrigger() {
  return (
    <button
      type="button"
      onClick={() => openPalette()}
      aria-label="Search"
      className="nav-find flex h-10 w-10 shrink-0 items-center justify-center gap-2.5 rounded-lg text-sm transition md:h-9 md:w-36 md:justify-start lg:w-[clamp(14rem,30vw,22.5rem)] md:px-3"
    >
      <Search className="h-4.5 w-4.5 shrink-0" aria-hidden />
      <span className="hidden flex-1 truncate text-left md:block">Search</span>
      <span className="hidden lg:block" aria-hidden>
        <Kbd keys={["Mod", "K"]} />
      </span>
    </button>
  );
}
