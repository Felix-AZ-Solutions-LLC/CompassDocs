"use client";

// The small "Settings" over every settings page: the way back to the front
// page (1.29.14), which has the title itself and so goes without it.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";
import { RAIL_GROUP_TEXT } from "./RailLink";

export function SettingsEyebrow() {
  if (usePathname() === "/admin") return null;
  return (
    <p className={`mb-4 ${RAIL_GROUP_TEXT}`}>
      <Link href="/admin" className="inline-flex items-center gap-1.5 hover:text-slate-700">
        <Settings className="h-3.5 w-3.5" aria-hidden /> Settings
      </Link>
    </p>
  );
}
