"use client";

// The one ⋯ menu (STYLEGUIDE §Row actions, "One main action, the rest in
// More"): a row or a header shows its one clear button, and everything else
// is a named item here. A trigger called "More actions for <what>", and a
// real menu: it opens on its first item, the arrow keys, Home and End walk
// it, Escape or a choice puts focus back on the trigger, and it opens
// upwards near the end of a scroll box (Popover places it).
//
//   <button className={buttonClass("secondary", "sm")} …>Edit</button>
//   <MoreMenu name={space.name} items={[
//     { key: "export", label: "Export", icon: <Download />, href: "/…" },
//     mayDelete && { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: remove },
//   ]} />
//
// Entries that don't apply are left out by the caller (`cond && {…}`), and a
// menu with none left renders nothing.

import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { MenuItem, MenuSeparator, Popover } from "@/components/Popover";
import { arrangeMenu, type MoreMenuEntry, type MoreMenuItem } from "./more-menu-items";

export type { MoreMenuEntry, MoreMenuItem };

/** The label, and under it what the action does. */
function MenuText({ label, description, id }: { label: string; description?: string; id: string }) {
  if (!description) return <span className="min-w-0 flex-1 truncate">{label}</span>;
  return (
    <span className="block min-w-0 flex-1 whitespace-normal">
      <span className="block">{label}</span>
      <span id={id} className="block text-xs text-slate-500">
        {description}
      </span>
    </span>
  );
}

export function MoreMenu({
  name,
  items = [],
  disabled = false,
  variant = "quiet",
  size = "sm",
  width = "w-56",
  align = "end",
  labeled = false,
  triggerRef,
  onOpen,
  children,
}: {
  /** What the actions are for: "More actions for {name}". */
  name: string;
  items?: MoreMenuEntry[];
  disabled?: boolean;
  /** "quiet" in a row, "bordered" beside a header's buttons. */
  variant?: "quiet" | "bordered";
  size?: "sm" | "md";
  width?: string;
  align?: "start" | "end";
  /** The word "More" with an arrow instead of ⋯, beside a page's labeled buttons (the document page). */
  labeled?: boolean;
  /** The trigger, for a panel an item opens in the menu's place. */
  triggerRef?: RefObject<HTMLButtonElement | null>;
  /** The menu is opening: whatever hangs from the same trigger goes. */
  onOpen?: () => void;
  /**
   * For a menu whose items come from elsewhere as MenuItems (the ticket's
   * share and incident hooks): shown instead of `items`. Each calls `close`
   * before it acts.
   */
  children?: (close: () => void) => ReactNode;
}) {
  const id = useId();
  // The item is called by its label; what it does is its description, not part of the name.
  const named = (i: MoreMenuItem) => (i.description ? { "aria-label": i.label, "aria-describedby": `${id}-${i.key}` } : {});
  const [open, setOpen] = useState(false);
  const own = useRef<HTMLButtonElement>(null);
  const btn = triggerRef ?? own;
  const list = arrangeMenu(items);
  if (!children && !list.length) return null;
  // Focus is on the trigger again before the action runs, so a dialog it
  // opens hands focus back there when it closes.
  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };
  const show = () => {
    onOpen?.();
    setOpen(true);
  };
  const label = `More actions for ${name}`;
  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        data-tt={labeled ? undefined : "More"}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" || open) return;
          e.preventDefault();
          show();
        }}
        className={labeled ? buttonClass("secondary", size, "px-3!") : iconButtonClass(variant, size)}
      >
        {labeled ? (
          <>
            More <ChevronDown className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden />
          </>
        ) : (
          <MoreHorizontal aria-hidden />
        )}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="menu" label={label} align={align} width={width}>
        {children
          ? children(close)
          : list.map((i) => (
              <div key={i.key} role="none">
                {i.rule && <MenuSeparator />}
                {i.href ? (
                  <Link
                    role="menuitem"
                    href={i.href}
                    {...named(i)}
                    data-tt={i.tt}
                    data-tt-wrap={i.tt ? "" : undefined}
                    onClick={() => setOpen(false)}
                    className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    {i.icon && (
                      <span className="shrink-0 text-slate-400 [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
                        {i.icon}
                      </span>
                    )}
                    <MenuText label={i.label} description={i.description} id={`${id}-${i.key}`} />
                  </Link>
                ) : (
                  <MenuItem
                    icon={i.icon}
                    danger={i.danger}
                    disabled={i.disabled}
                    {...named(i)}
                    data-tt={i.tt}
                    data-tt-wrap={i.tt ? "" : undefined}
                    onClick={() => {
                      close();
                      void i.onClick?.();
                    }}
                  >
                    {i.description ? <MenuText label={i.label} description={i.description} id={`${id}-${i.key}`} /> : i.label}
                  </MenuItem>
                )}
              </div>
            ))}
      </Popover>
    </div>
  );
}
