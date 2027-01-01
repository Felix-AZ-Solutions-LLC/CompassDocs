"use client";

// How a space's documents are laid out (1.37.0): one button, "View: Cards",
// and a menu of every layout. What is chosen is in the address, so a link
// shows it, and is this browser's usual layout in that space from then on.

import { useEffect, useState } from "react";
import { ChevronDown, History, PanelTop, LayoutGrid, ListTree, SquareKanban, Table2, Tags, type LucideIcon } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { PickMenu } from "@/components/helpdesk/desk/PickMenu";
import { spaceViewCookie, viewCookieIn } from "@/lib/space-view-pref";
import { SPACE_VIEWS, type SpaceView } from "@/lib/types";
import { oneOf, useListParam } from "@/lib/use-list-state";

const VIEWS: { key: SpaceView; label: string; icon: LucideIcon }[] = [
  { key: "front", label: "Front page", icon: PanelTop },
  { key: "cards", label: "Cards", icon: LayoutGrid },
  { key: "table", label: "Table", icon: Table2 },
  { key: "tree", label: "Tree", icon: ListTree },
  { key: "board", label: "Board", icon: SquareKanban },
  { key: "timeline", label: "Timeline", icon: History },
  { key: "tags", label: "By tag", icon: Tags },
];
/** Without nested pages there is no tree. */
const offered = (nested: boolean) => VIEWS.filter((v) => v.key !== "tree" || nested);

/** `first`: what the server drew, from this browser's cookie or the space's default. */
export function useSpaceView(spaceId: number, first: SpaceView, nested: boolean): [SpaceView, (v: SpaceView) => void] {
  const keys = offered(nested).map((v) => v.key);
  const [picked, setPicked] = useListParam("view", oneOf(["", ...keys], ""), { clears: ["sort", "by", "folded", "open", "more", "rows"] });
  const [usual, setUsual] = useState<SpaceView>(keys.includes(first) ? first : keys[0]);
  const keep = (v: SpaceView) => void (document.cookie = spaceViewCookie(viewCookieIn(document.cookie), spaceId, v, window.location.protocol === "https:"));

  // Chosen before 1.37.0, when only the browser knew.
  const key = `compass_space_view_${spaceId}`;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key) as SpaceView | null;
      if (!saved) return;
      localStorage.removeItem(key);
      if (!SPACE_VIEWS.includes(saved)) return;
      keep(saved);
      if (keys.includes(saved)) setUsual(saved);
    } catch {
      /* storage off */
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return [
    picked || usual,
    (v) => {
      setPicked(v);
      setUsual(v);
      keep(v);
    },
  ];
}

export function SpaceViewMenu({ view, onPick, nested }: { view: SpaceView; onPick: (v: SpaceView) => void; nested: boolean }) {
  const options = offered(nested);
  return (
    <PickMenu
      label="View"
      value={view}
      options={options.map((v) => ({ value: v.key, label: v.label, icon: <v.icon className="h-4 w-4" aria-hidden /> }))}
      onPick={onPick}
      width="w-48"
      trigger={(props) => (
        <button type="button" {...props} className={buttonClass("secondary", "md")}>
          {/* A phone has no room for the word; it is still the button's name. */}
          <span>
            <span className="max-sm:sr-only">View: </span>
            {options.find((v) => v.key === view)?.label}
          </span>
          <ChevronDown className="h-4 w-4" aria-hidden />
        </button>
      )}
    />
  );
}
