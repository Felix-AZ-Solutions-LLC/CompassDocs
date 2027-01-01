// Deleted desk settings (1.29.14): the words and shapes the screens and the
// server share. Client-safe.

export const DELETED_SETTING_KINDS = ["macro", "automation", "request_type", "workflow", "canned", "checklist"] as const;
export type DeletedSettingKind = (typeof DELETED_SETTING_KINDS)[number];

/** As in the Trash and the recycle bin. */
export const DELETED_SETTING_DAYS = 30;

export const DELETED_SETTING_WORDS: Record<DeletedSettingKind, { one: string; many: string }> = {
  macro: { one: "macro", many: "macros" },
  automation: { one: "rule", many: "rules" },
  request_type: { one: "request type", many: "request types" },
  workflow: { one: "workflow", many: "workflows" },
  canned: { one: "canned response", many: "canned responses" },
  checklist: { one: "checklist", many: "checklists" },
};

export interface DeletedSetting {
  id: number;
  kind: DeletedSettingKind;
  item_id: number;
  title: string;
  deleted_by_name: string;
  deleted_at: string;
  /** Whole days until it is gone for good. */
  days_left: number;
}
