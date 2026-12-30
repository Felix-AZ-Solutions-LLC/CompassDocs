// Which desk settings a person may open (1.29.14), asked outside the desk:
// the workspace settings' search and front page, and Ctrl K. The same answers
// the desk's own layout uses (app/(desk)/desk-access). Null without the
// licence or without anything to do on the desk. Server-only.

import "server-only";
import { cache } from "react";
import type { SessionUser } from "../types";
import { helpdeskCapabilities } from "./access";
import { DESK_SETTINGS_PAGES, type DeskSettingsViewer } from "./desk-settings-registry";
import { hdCapsFor } from "./roles";

export const deskViewerFor = cache(async (user: SessionUser, reachable: readonly string[]): Promise<DeskSettingsViewer | null> => {
  try {
    const caps = await helpdeskCapabilities(user);
    if (!caps.licensed || !(caps.agent || caps.admin || caps.reports)) return null;
    return { caps: (await hdCapsFor(user)).caps, adminSections: reachable.filter((h) => DESK_SETTINGS_PAGES.some((p) => p.adminSection === h)) };
  } catch {
    // Its tables mid-migration: the workspace's settings are searched alone.
    return null;
  }
});
