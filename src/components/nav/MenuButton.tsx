"use client";

// The menu in the bar on a phone (1.37.0, STYLEGUIDE §The sidebar, "On a
// phone"): the side strip isn't on screen there, so this brings it in with its
// panel. A dot while work waits in it, where the strip's own numbers can't be
// seen (globals.css .nav-menu-dot).

import { Menu } from "lucide-react";
import { BAR_BUTTON } from "../NotificationsBell";
import { toggleSidePanel } from "./panel-toggle";

export function MenuButton() {
  return (
    <button
      type="button"
      onClick={toggleSidePanel}
      aria-haspopup="dialog"
      aria-label="Open the menu"
      data-tt="Open the menu"
      data-tt-pos="bottom"
      data-tt-align="start"
      className={`${BAR_BUTTON} -ml-1.5 shrink-0 pointer-coarse:h-11 pointer-coarse:w-11 md:hidden`}
    >
      <Menu className="h-5 w-5" aria-hidden />
      <span className="nav-dot nav-menu-dot" aria-hidden />
    </button>
  );
}
