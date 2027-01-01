// The desk capabilities that open each kind's own settings page, and so its deleted ones.

import { CHECKLIST_MANAGE_CAPS } from "@/lib/helpdesk/checklists-caps";
import type { HdCap } from "@/lib/helpdesk/roles-shared";
import type { DeletedSettingKind } from "@/lib/helpdesk/deleted-settings-shared";

const MACROS: HdCap[] = ["macros.manage_personal", "macros.manage_team", "macros.manage_all", "departments.manage"];

export const DELETED_SETTINGS_CAPS: Record<DeletedSettingKind, HdCap[]> = {
  macro: MACROS,
  canned: MACROS,
  automation: ["automations.manage", "departments.manage"],
  request_type: ["request_types.manage", "departments.manage"],
  workflow: ["workflows.manage", "departments.manage"],
  checklist: [...CHECKLIST_MANAGE_CAPS, "departments.manage"],
};
export const ALL_DELETED_SETTINGS_CAPS: HdCap[] = [...new Set(Object.values(DELETED_SETTINGS_CAPS).flat())];
