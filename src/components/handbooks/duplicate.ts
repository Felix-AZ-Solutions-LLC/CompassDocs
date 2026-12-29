// "Duplicate…" on a handbook (1.29.9), from the list and from its editor: ask
// for the copy's name, make it, say what stayed behind. Resolves to the
// copy's id, or null when it was called off or refused (said in a toast).

import { promptDialog } from "@/components/Dialog";
import { toast } from "@/components/Toasts";
import { copyTitle, HANDBOOK_TITLE_MAX } from "@/lib/handbook-shared";

export async function duplicateHandbook(h: { id: number; title: string }): Promise<number | null> {
  const title = await promptDialog({
    title: `Duplicate "${h.title}"`,
    body: "The copy is a draft with the same introduction, readers, sections and documents. Its confirmations start from nothing, and links to this handbook stay with this one.",
    label: "Name of the copy",
    initial: copyTitle(h.title),
    confirmLabel: "Duplicate",
    validate: (v) => (!v.trim() ? "Give the copy a name." : v.trim().length > HANDBOOK_TITLE_MAX ? `Up to ${HANDBOOK_TITLE_MAX} characters.` : undefined),
  });
  if (title === null) return null;
  try {
    const res = await fetch(`/api/handbooks/${h.id}/duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; handbook?: { id: number }; left_out?: number };
    if (!res.ok || !data.handbook) {
      toast("error", data.error || "Couldn't duplicate the handbook.");
      return null;
    }
    const n = data.left_out ?? 0;
    toast("ok", n > 0 ? `Handbook duplicated. ${n} ${n === 1 ? "document" : "documents"} stayed behind: not published now, or in a space you can't add from.` : "Handbook duplicated.");
    return data.handbook.id;
  } catch {
    toast("error", "Couldn't duplicate the handbook.");
    return null;
  }
}
