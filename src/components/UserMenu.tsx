"use client";

// The person at the end of the bar across the top (1.33.0): their picture, and
// behind it one menu with their account, What's new, the theme and Sign out.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Gift, LogOut, UserRound } from "lucide-react";
import { MenuItem, MenuSeparator, Popover } from "./Popover";
import { useThemePref } from "./ThemeToggle";
import { UserAvatar } from "./UserAvatar";
import { BAR_BUTTON } from "./NotificationsBell";
import { ROLE_LABEL } from "@/lib/types";
import type { SessionUser } from "@/lib/types";
import { forgetOnSignOut } from "./drafts/sign-out";

/**
 * The menu's second line: the person's role, or, in a CompassDocs support
 * session (1.21.4), what that session may do. A read-only support session
 * runs on an administrator-shaped account but can change nothing, so
 * "Admin" there would mislead.
 */
export function roleLine(user: Pick<SessionUser, "role" | "support">): string {
  if (user.support) return user.support.level === "read_only" ? "Support · read-only" : "Support · admin";
  return ROLE_LABEL[user.role];
}

const MENU_LINK = "flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 [&>svg]:text-slate-400";

export function UserMenu({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  // Here and not in the menu: the account's theme applies whether or not it is ever opened.
  const theme = useThemePref(user.theme, open);
  const display = user.name || user.username;

  async function logout() {
    // Reply pop-outs close and this browser keeps no drafts (a shared computer).
    forgetOnSignOut();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${display}, account menu`}
        data-tt={display}
        data-tt-pos="bottom"
        className={BAR_BUTTON}
      >
        <UserAvatar name={display} avatar={user.avatar} size="sm" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="menu" label="Account menu" align="end" width="w-60">
        <div role="presentation" className="px-2 pb-1.5 pt-1">
          <p className="break-words text-sm font-semibold text-slate-900">{display}</p>
          <p className="text-xs text-slate-500">{roleLine(user)}</p>
        </div>
        <MenuSeparator />
        <Link href="/account" role="menuitem" onClick={() => setOpen(false)} className={MENU_LINK}>
          <UserRound aria-hidden /> Your account
        </Link>
        <Link href="/whats-new" role="menuitem" onClick={() => setOpen(false)} className={MENU_LINK}>
          <Gift aria-hidden /> What's new
        </Link>
        {/* It stays open: each press shows the next one at work. */}
        <MenuItem icon={<theme.Icon />} onClick={theme.cycle} aria-label={`Theme: ${theme.label}. Change to ${theme.nextLabel}`}>
          Theme <span className="text-slate-500">· {theme.label}</span>
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<LogOut />} onClick={logout}>
          Sign out
        </MenuItem>
      </Popover>
    </div>
  );
}
