// The front page of Settings (1.29.14, /admin): what needs attention, the
// pages this person uses most, and the latest changes. Server-only.
//
// Everything here belongs to a settings page and is shown only to someone who
// may open that page: each attention item is asked for only then (not asked
// and hidden), and a recent change needs its own page as well as the audit
// log. The checks are the ones Diagnostics, Connections and the outbox
// already had, in their quiet form: nothing here signs in or calls anyone.
// Whether an update waits is what the last check found (lib/version); when
// there has been none since the start, the page asks for one from the
// browser, as System did when it was the first page of Settings.

import "server-only";
import { reachableSettingsSections } from "./auth";
import type { AuditRow } from "./audit";
import { actionLabel } from "./audit-labels";
import { isCloud } from "./cloud";
import { expiryChip, expiryState, type ConnectionRow } from "./connections-shared";
import { pool } from "./db";
import { enterpriseLicensed } from "./ee";
import { deskViewerFor } from "./helpdesk/desk-viewer";
import { SETTINGS_ACTIONS, settingsPageOfAction } from "./settings-changes";
import { canOpenSettingsHref, settingsPlace, type SettingsReach } from "./settings-find";
import type { AttentionItem, RecentChange } from "./settings-home-shared";
import type { SessionUser } from "./types";

export type { AttentionItem, RecentChange } from "./settings-home-shared";

/** What this person may open, in both areas. */
export async function settingsReach(user: SessionUser): Promise<SettingsReach> {
  const reachable = await reachableSettingsSections(user);
  return { reachable, desk: await deskViewerFor(user, reachable) };
}

// --- What needs attention ---------------------------------------------------------

const S = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const DAY = 86_400_000;

/** The pages an item can belong to, each with its question. Asked only for someone who may open the page. */
const CHECKS: { href: string; run: (user: SessionUser) => Promise<AttentionItem | AttentionItem[] | null> }[] = [
  {
    href: "/admin/notifications/email",
    run: async () => {
      const { mailConfigured } = await import("./mail-config");
      const { checkMail } = await import("./diagnostics");
      const [set, check] = await Promise.all([mailConfigured(), checkMail()]);
      if (check.status === "pass") return null;
      const oneClick = !set && (await enterpriseLicensed());
      return {
        key: set ? "mail" : "mail_off",
        icon: "mail",
        serious: check.status === "fail",
        title: !set ? "Email isn't set up" : check.status === "fail" ? "Email can't be sent" : "Email needs a look",
        detail: !set ? "Reminders, digests and newsletters can't be sent." : check.detail,
        href: oneClick ? "/admin/notifications/email#microsoft-365" : "/admin/notifications/email",
        action: set ? "Open Email" : oneClick ? "Connect Microsoft" : "Set up email",
        optional: !set,
      };
    },
  },
  {
    href: "/admin/notifications/email",
    run: async () => {
      const { checkOutbox } = await import("./diagnostics");
      const c = await checkOutbox();
      // Held helpdesk replies belong to the desk's own Email page, below.
      if (!c || c.status === "pass" || !c.fix || c.fix.href.startsWith("/desk/")) return null;
      return { key: "outbox", icon: "mail", serious: c.status === "fail", title: c.status === "fail" ? "Sending email is paused" : "Some email didn't go out", detail: c.detail, href: c.fix.href, action: "Open the outbox" };
    },
  },
  {
    href: "/desk/settings/email",
    run: async () => {
      const hold = await (await import("./mail-outbox")).deskHold();
      if (!hold) return null;
      return { key: "desk_mail", icon: "mail", serious: true, title: `${S(hold.waiting, "helpdesk reply", "helpdesk replies")} waiting to be sent`, detail: hold.reason, href: "/desk/settings/email#microsoft-365", action: "Fix the desk's email" };
    },
  },
  {
    href: "/desk/settings/email",
    run: async () => {
      const r = await pool().query<{ address: string; last_error: string }>("SELECT address, last_error FROM hd_m365_mailboxes WHERE last_error <> '' ORDER BY last_error_at DESC NULLS LAST LIMIT 20");
      if (!r.rows.length) return null;
      const [first] = r.rows;
      return { key: "help_mailboxes", icon: "mail", serious: true, title: r.rows.length === 1 ? `${first.address} can't be read` : `${r.rows.length} help mailboxes can't be read`, detail: first.last_error, href: "/desk/settings/email#microsoft-365", action: "Open Email" };
    },
  },
  {
    href: "/admin/ai",
    run: async () => {
      const { aiAvailable } = await import("./ai-config");
      if (await aiAvailable()) return null;
      return { key: "ai_off", icon: "ai", title: "AI is off", detail: "Ask uses keywords only, and proofreading and writing help are off.", href: "/admin/ai#provider", action: "Connect", optional: true };
    },
  },
  {
    href: "/admin/license",
    run: async () => {
      const { licenseState } = await import("./license");
      const s = await licenseState();
      // One about to end, or ended, is said above every settings page (admin/layout).
      if (s.status !== "invalid") return null;
      return { key: "license", icon: "key", serious: true, title: "The license isn't valid", detail: s.reason, href: "/admin/license#license-key", action: "Open License" };
    },
  },
  {
    href: "/desk/settings/agents",
    run: async () => {
      const { checkHelpdeskAgents } = await import("./diagnostics");
      const c = await checkHelpdeskAgents();
      if (!c || c.status !== "warn" || c.fix?.href !== "/desk/settings/agents") return null;
      return { key: "agents", icon: "people", title: "More agents than the license covers", detail: c.detail, href: "/desk/settings/agents", action: "Open Agents" };
    },
  },
  {
    href: "/admin/backups",
    run: async () => {
      if (isCloud()) return null;
      const { getAppSettings } = await import("./settings-store");
      const every = { daily: 1, weekly: 7 }[(await getAppSettings()).backup_frequency as string];
      if (!every) return null;
      const { listBackups } = await import("./backup");
      const [newest] = await listBackups();
      // The hourly job starts one as soon as one is due, so a day over is a backup that failed.
      if (!newest || Date.now() - Date.parse(newest.created_at) < (every + 1) * DAY) return null;
      return { key: "backups", icon: "backup", serious: true, title: "Backups have stopped", detail: `The last one is from ${new Date(newest.created_at).toISOString().slice(0, 10)}; one is due every ${every === 1 ? "day" : "week"}.`, href: "/admin/backups", action: "Open Backups" };
    },
  },
  {
    href: "/admin/directory/export",
    run: async () => {
      const [{ getExportRunLog }, { listExportPresets }] = await Promise.all([import("./directory-export-schedule"), import("./directory-export-config")]);
      const [log, presets] = await Promise.all([getExportRunLog(), listExportPresets()]);
      const failed = presets.filter((p) => p.schedule.frequency !== "off" && log[p.id]?.ok === false);
      if (!failed.length) return null;
      return { key: "directory_exports", icon: "job", title: failed.length === 1 ? `The scheduled export “${failed[0].name}” wasn't sent` : `${failed.length} scheduled exports weren't sent`, detail: log[failed[0].id].detail || "", href: "/admin/directory/export#schedule", action: "Open Export" };
    },
  },
  {
    href: "/admin/notifications",
    run: async () => {
      const { listWebhooks } = await import("./db");
      const failed = (await listWebhooks()).filter((h) => h.enabled === 1 && (h.last_status ?? "").startsWith("failed"));
      if (!failed.length) return null;
      return { key: "webhooks", icon: "job", title: failed.length === 1 ? `Messages to “${failed[0].name || "a channel"}” aren't arriving` : `Messages to ${failed.length} channels aren't arriving`, detail: `Last try: ${failed[0].last_status}.`, href: "/admin/notifications", action: "Open Webhooks" };
    },
  },
  {
    href: "/admin/support-access",
    run: async () => {
      const r = await pool().query<{ n: number }>("SELECT count(*)::int AS n FROM support_requests WHERE status = 'pending'");
      const n = r.rows[0]?.n ?? 0;
      return n ? { key: "support", icon: "people", title: n === 1 ? "CompassDocs support asks for access" : `${n} requests from CompassDocs support`, detail: "Nothing opens until someone approves it.", href: "/admin/support-access#waiting", action: "Review" } : null;
    },
  },
  {
    href: "/admin/system",
    run: async () => {
      if (isCloud()) return null;
      const { knownUpdate } = await import("./version");
      const u = knownUpdate();
      return u?.available ? updateItem(u.latest) : null;
    },
  },
];

export const updateItem = (latest: string): AttentionItem => ({
  key: "update",
  icon: "update",
  title: `CompassDocs ${latest.replace(/^v/, "")} is available`,
  detail: "What changed, and how to update, are on the System page.",
  href: "/admin/system#version",
  action: "See the update",
});

/** A connection to look at: its secret ends soon or has ended, or it doesn't work. */
function connectionItem(r: ConnectionRow, now: Date): AttentionItem {
  const state = expiryState(r.expiry, now);
  const vendor = r.vendor === "microsoft" ? "Microsoft" : "Google";
  if (state === "expired" || state === "soon") {
    const chip = expiryChip(r.expiry, now)!.text;
    return {
      key: `connection_${r.key}`,
      icon: "key",
      serious: state === "expired",
      title: `${r.name} (${vendor}): ${chip.charAt(0).toLowerCase()}${chip.slice(1)}`,
      detail: `${r.expiry!.what}. ${state === "expired" ? "It stopped working when it ended." : "It stops working when it ends."}`,
      href: r.href,
      action: "Renew",
    };
  }
  return { key: `connection_${r.key}`, icon: "plug", serious: true, title: `${r.name} (${vendor}) needs a look`, detail: r.note, href: r.href, action: "Open" };
}

/**
 * What waits for someone, for this person: the serious first, in the order
 * above. A check that fails is left out and logged: this page always opens.
 */
export async function attentionFor(user: SessionUser, reach: SettingsReach, now = new Date()): Promise<AttentionItem[]> {
  const ask = async (key: string, run: () => Promise<AttentionItem | AttentionItem[] | null>) => {
    try {
      const r = await run();
      return r === null ? [] : Array.isArray(r) ? r : [r];
    } catch (e) {
      console.error(`[settings] ${key}:`, e instanceof Error ? e.message : e);
      return [];
    }
  };
  const open = CHECKS.filter((c) => canOpenSettingsHref(reach, c.href));
  const found = await Promise.all([
    ...open.map((c) => ask(c.href, () => c.run(user))),
    // Each row of it already asks for its own page (lib/connections).
    ask("connections", async () => {
      const { connectionsView } = await import("./connections");
      const view = await connectionsView(user, now);
      return [...view.microsoft, ...view.google].filter((r) => canOpenSettingsHref(reach, r.href) && (r.status === "attention" || view.expiring.includes(r.key))).map((r) => connectionItem(r, now));
    }),
  ]);
  let items = found.flat();
  // Workspace email has a check of its own, which says the same of an ending secret.
  if (items.some((i) => i.key === "mail")) items = items.filter((i) => i.key !== "connection_ms_workspace_mail");
  const hidden = new Set((await pool().query<{ item: string }>("SELECT item FROM settings_hidden_notes WHERE user_id = $1", [user.id])).rows.map((r) => r.item));
  return items.filter((i) => !(i.optional && hidden.has(i.key))).sort((a, b) => Number(!!b.serious) - Number(!!a.serious));
}

/** The items a person may ask not to be shown again. */
const OPTIONAL = new Set(["mail_off", "ai_off"]);

/** Hide one for this person, or show it again. False for anything that isn't theirs to hide. */
export async function hideAttention(userId: number, item: unknown, hidden: boolean): Promise<boolean> {
  if (typeof item !== "string" || !OPTIONAL.has(item)) return false;
  if (hidden) await pool().query("INSERT INTO settings_hidden_notes (user_id, item) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, item]);
  else await pool().query("DELETE FROM settings_hidden_notes WHERE user_id = $1 AND item = $2", [userId, item]);
  return true;
}

// --- The pages someone uses most -------------------------------------------------

const HALF_LIFE_DAYS = 30;
/** What a visit from `at` still counts now. */
const DECAYED = `score * power(0.5, GREATEST(0, extract(epoch FROM now() - at)) / ${HALF_LIFE_DAYS * 86_400}.0)`;

/** Count a visit. The page's own address is kept, never what was asked for; coming back within ten minutes is one visit. */
export async function noteVisit(user: SessionUser, reach: SettingsReach, path: unknown): Promise<boolean> {
  if (typeof path !== "string" || path.length > 200 || user.support) return false;
  const place = settingsPlace(reach, path.split(/[?#]/)[0]);
  if (!place) return false;
  await pool().query(
    `INSERT INTO settings_page_visits AS v (user_id, href) VALUES ($1, $2)
     ON CONFLICT (user_id, href) DO UPDATE SET score = v.score * power(0.5, extract(epoch FROM now() - v.at) / ${HALF_LIFE_DAYS * 86_400}.0) + 1, at = now()
      WHERE v.at < now() - interval '10 minutes'`,
    [user.id, place.href]
  );
  return true;
}

/** The addresses of the pages used most, best first. The page itself leaves out what no longer opens (usualPlaces). */
export async function usedPagesFor(user: SessionUser): Promise<string[]> {
  const r = await pool().query<{ href: string }>(`SELECT href FROM settings_page_visits WHERE user_id = $1 ORDER BY ${DECAYED} DESC, at DESC LIMIT 20`, [user.id]);
  return r.rows.map((x) => x.href);
}

// --- The latest changes --------------------------------------------------------------

/** The last changes to settings, for someone who may read the audit log, of the pages they may open. */
export async function recentChangesFor(reach: SettingsReach, limit = 5): Promise<RecentChange[]> {
  if (!reach.reachable.includes("/admin/audit")) return [];
  const opens = SETTINGS_ACTIONS.filter((a) => canOpenChange(reach, settingsPageOfAction(a)!));
  if (!opens.length) return [];
  // The newest twenty thousand events are looked through, whatever the log's size.
  const { rows } = await pool().query<Pick<AuditRow, "id" | "at" | "actor_name" | "action" | "target_label">>(
    `SELECT id::text, at, actor_name, action, target_label
       FROM (SELECT id, at, actor_name, action, target_label FROM audit_log ORDER BY at DESC, id DESC LIMIT 20000) newest
      WHERE action = ANY($1::text[]) ORDER BY at DESC, newest.id DESC LIMIT $2`,
    [opens, limit]
  );
  return rows.map(changeOf);
}

/** The workflow pages are the desk's, outside its settings: whoever may change workflows. */
function canOpenChange(reach: SettingsReach, href: string): boolean {
  if (href === "/desk/workflows") return !!reach.desk?.caps.some((c) => c.startsWith("workflows.") || c === "settings.manage");
  return canOpenSettingsHref(reach, href);
}

function changeOf(r: Pick<AuditRow, "id" | "at" | "actor_name" | "action" | "target_label">): RecentChange {
  return { id: r.id, at: new Date(r.at).toISOString(), who: r.actor_name, what: actionLabel(r.action), target: r.target_label ?? "", href: settingsPageOfAction(r.action)! };
}
