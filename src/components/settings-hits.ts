"use client";

// What the two settings rails, the front page and Ctrl K share (1.29.14): the
// rows of one search over both areas, and the note that a settings page was
// opened, which "You use these most" is made from.

import { useEffect, useRef } from "react";
import { AREA_LABEL, findSettings, settingsPlace, type SettingsArea, type SettingsReach } from "@/lib/settings-find";
import type { SettingsRailHit } from "./SettingsRail";

/**
 * Rows for a rail. A section of the area the person is in is drawn like the
 * rail's own row; one of the other area says which ("Desk settings"), because
 * both have an Email and a Notifications.
 */
export function railHits(reach: SettingsReach, query: string, here: SettingsArea, active: (href: string) => boolean): SettingsRailHit[] {
  return findSettings(reach, query, { from: here }).map((h) => {
    const away = h.area !== here;
    if (h.kind === "section" && !away) return { key: h.key, href: h.href, label: h.label, section: { icon: h.icon, active: active(h.href) } };
    return { key: h.key, href: h.href, label: h.label, trail: [...(away ? [AREA_LABEL[h.area]] : []), ...h.trail, ...(h.kind === "section" ? [] : [h.kind === "page" ? "page" : "setting"])] };
  });
}

/** Say that this settings page was opened, once per page. Best effort: the front page is as useful without it. */
export function useSettingsVisit(reach: SettingsReach, path: string) {
  const last = useRef("");
  const href = settingsPlace(reach, path)?.href ?? "";
  useEffect(() => {
    if (!href || last.current === href) return;
    last.current = href;
    void fetch("/api/settings/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ href }), keepalive: true }).catch(() => {});
  }, [href]);
}
