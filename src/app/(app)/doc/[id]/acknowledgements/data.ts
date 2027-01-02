import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { featureEnabled } from "@/lib/ee";
import { spaceScopeFor, scopeAllows, userHolds } from "@/lib/access";
import { ackStatusForDocument } from "@/lib/db";
import { cachedDocument } from "@/lib/page-data";

// What every Read confirmation page shares (1.10.0): the guards and the
// roster. React's cache() is per request, so the layout and the page it
// wraps check the permission once and read the roster once, and a later
// write is never served stale.

/**
 * Without the policy_ack license: what the layout's gate shows in place of
 * these pages, which render nothing themselves. Null with it. For whoever may
 * read rosters, and the same for every document: nothing is looked up yet.
 */
export const ackUnlicensed = cache(async (): Promise<{ canManage: boolean } | null> => {
  const user = await requirePermission("approver", "document.ack_roster_read");
  if (await featureEnabled("policy_ack")) return null;
  return { canManage: await userHolds(user, "workspace.settings_read", { legacyMin: "admin" }) };
});

/**
 * The guards today's roster page had, in one place: the roster permission,
 * the policy_ack licence and the viewer's space scope. The layout calls it
 * to keep the chrome from rendering for someone about to be redirected;
 * each page calls it again (the settings convention) and gets the memoised
 * answer.
 */
export const ackPageContext = cache(async (docId: number) => {
  const user = await requirePermission("approver", "document.ack_roster_read");
  if (!(await featureEnabled("policy_ack"))) notFound();
  const doc = await cachedDocument(docId);
  if (!doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) notFound();
  return { user, doc };
});

/**
 * The roster, read once: the layout counts it and the Record page lists it.
 * Read as the viewer (ackPageContext, memoised), so a handbook-only person's
 * handbook is named only to someone who may see it (1.18.3).
 */
export const cachedAckRows = cache(async (docId: number) => {
  const { user } = await ackPageContext(docId);
  return ackStatusForDocument(docId, user.id);
});
