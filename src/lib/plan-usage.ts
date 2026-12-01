// CompassDocs Cloud plan usage (1.22.0, design H): what the workspace
// counts, keeps and shows. Only a cloud workspace with a plan (lib/plan)
// counts, shows or caps anything; self-hosted, nothing here writes a row.
//
//   Active users   a person who signed in or used the app on at least one
//                  day this month (UTC), once, whatever they did: noted on
//                  the session check (lib/auth currentSession), a bearer
//                  credential's request (MCP, the v1 API: they count as
//                  themselves) and a customer portal session (requesters
//                  count only when they sign in: Decision 3). Not counted:
//                  people who only email the help address, share-link and
//                  public-site visitors, CompassDocs support sessions (their
//                  service accounts), disabled accounts.
//   Agents         people with a desk role on the day of the count
//                  (lib/helpdesk/roles-agents: the licence's own definition).
//   Storage        the stored files (attachments, images, ticket files) plus
//                  documents' text, version history and the Trash
//                  (Decision 4). Never backups, workspace exports or the
//                  search index.
//   AI             every AI request's tokens at the provider's price list
//                  (lib/helpdesk/claude/shared estimateCostUsd, the desk
//                  limits' own calculation), tagged with its feature: the
//                  desk's ledger (hd_claude_usage) plus ai_usage for Ask,
//                  Write and Proofread, and MCP.
//
// Once a day (and every 6 hours with the licence check-in's cadence) the
// counts are written to plan_usage_daily under an advisory lock, so
// replicas count once; thresholds are checked after the count (one email
// per meter per threshold per month, never more than one a day) and the
// day's counts go to the console (lib/plan-report). 13 months are kept.
//
// The AI cap (Decision 2: off by default) is checked before every AI
// request against the running total (aiGate), so it can be passed by at
// most the one request already admitted. Server-only.

import "server-only";
import { isCloud } from "./cloud";
import { getSetting, setSetting } from "./db";
import { hq, hqOne, withTx } from "./helpdesk/db-core";
import { estimateCostUsd, type ClaudeTokens } from "./helpdesk/claude/shared";
import type { FileStore } from "./file-store";
import { cloudPlanState, type PlanState } from "./plan";
import {
  AI_FEATURES,
  GB,
  agentHoldAt,
  agentsState,
  aiPace,
  aiSpend,
  aiState,
  bufferCap,
  dayKey,
  extraAgents,
  lastMonths,
  meterState,
  monthKey,
  monthName,
  monthStart,
  nextMonthStartLabel,
  planLabel,
  PLAN_CATALOGUE,
  spendingInForce,
  storageSteps,
  thresholdsToEmail,
  trialView,
  visibleNotices,
  dismissalKey,
  validEmail,
  billingContactFrom,
  type AiFeature,
  type AiSpendView,
  type AiSpending,
  type MeterKey,
  type MeterReading,
  type PlanNotice,
  type PlanOverview,
  type PlanPerson,
  type Threshold,
  type TrendPoint,
} from "./plan-shared";

export const AI_SPENDING_SETTING = "plan_ai_spending";
export const AI_CAP_SETTING = "plan_ai_cap_usd";
export const BILLING_CONTACT_SETTING = "plan_billing_contact";
/** How long counts are kept (the trends read six of them). */
export const HISTORY_MONTHS = 13;
/** How often the counts are refreshed (the licence check-in's cadence). */
export const COUNT_EVERY_MS = 6 * 60 * 60_000;

// --- Active users --------------------------------------------------------------------------

const G = globalThis as unknown as { __compassPlanActive?: { day: string; seen: Set<string> } };

/**
 * Note that someone used the workspace today (cloud mode only; once per
 * person per day per process). Never throws and never waits: the request
 * that noted it is not held up.
 */
export function noteActive(kind: "user" | "portal", id: number, now: Date = new Date()): void {
  if (!isCloud() || !Number.isInteger(id) || id <= 0) return;
  const day = dayKey(now);
  const s = (G.__compassPlanActive ??= { day, seen: new Set() });
  if (s.day !== day) {
    s.day = day;
    s.seen = new Set();
  }
  const key = `${kind}:${id}`;
  if (s.seen.has(key)) return;
  s.seen.add(key);
  void recordActive(kind, id, now).catch(() => s.seen.delete(key));
}

/** The row noteActive writes (awaitable, for tests). */
export async function recordActive(kind: "user" | "portal", id: number, now: Date = new Date()): Promise<void> {
  await hq(
    `INSERT INTO plan_active_users (month, kind, subject_id, first_at, last_at) VALUES ($1, $2, $3, $4, $4)
     ON CONFLICT (month, kind, subject_id) DO UPDATE SET last_at = GREATEST(plan_active_users.last_at, EXCLUDED.last_at)`,
    [monthStart(now), kind, id, now]
  );
}

/** Tests: forget which people this process noted today. */
export function resetActiveMemoForTests(): void {
  G.__compassPlanActive = undefined;
}

/** The roles people count under, highest first (design A6: each person counts once, under their highest role). */
export const COUNTED_AS = ["Agents", "Admins", "Approvers", "Editors", "Viewers", "Requesters"] as const;
export type CountedAs = (typeof COUNTED_AS)[number];

const ROLE_KIND: Record<string, CountedAs> = { admin: "Admins", approver: "Approvers", editor: "Editors", viewer: "Viewers" };

interface ActiveRow {
  kind: "user" | "portal";
  subject_id: number;
  last_at: string;
  name: string;
  role: string;
}

/**
 * Everyone counted in the month that starts `month` ("2026-11-01"), before
 * `before` (exclusive). One person, one row: a portal contact whose email is
 * an app user's who also counted that month is that user (who counts under
 * the higher role), not a second person. Done here, in SQL, so the count,
 * the chips and the list are always the same people.
 */
async function activeRows(month: string, before: Date): Promise<ActiveRow[]> {
  return hq<ActiveRow>(
    `SELECT a.kind, a.subject_id, a.last_at,
            CASE WHEN a.kind = 'user' THEN coalesce(nullif(u.name, ''), u.username) ELSE coalesce(nullif(c.name, ''), c.email) END AS name,
            coalesce(u.role, '') AS role
       FROM plan_active_users a
       LEFT JOIN users u ON a.kind = 'user' AND u.id = a.subject_id
       LEFT JOIN hd_portal_contacts c ON a.kind = 'portal' AND c.id = a.subject_id
      WHERE a.month = $1 AND a.first_at < $2
        AND ((a.kind = 'user' AND u.id IS NOT NULL AND u.status = 'active' AND u.auth_provider <> 'compassdocs_support')
             OR (a.kind = 'portal' AND c.id IS NOT NULL
                 AND NOT EXISTS (
                   SELECT 1 FROM plan_active_users a2
                     JOIN users u2 ON u2.id = a2.subject_id
                    WHERE a2.month = a.month AND a2.kind = 'user' AND a2.first_at < $2
                      AND u2.status = 'active' AND u2.auth_provider <> 'compassdocs_support'
                      AND u2.email <> '' AND lower(u2.email) = lower(c.email))))`,
    [month, before]
  );
}

/** Who is on the desk. A failure fails the count (never a desk of nobody). */
async function deskAgentSet(): Promise<Set<number>> {
  const { deskAgentIds } = await import("./helpdesk/roles-agents");
  return new Set(await deskAgentIds());
}

/** How a row counts: Agent for anyone on the desk, else their workspace role; a portal contact is a Requester. */
export function countedAs(row: Pick<ActiveRow, "kind" | "role" | "subject_id">, agents: Set<number>): CountedAs {
  if (row.kind === "portal") return "Requesters";
  if (agents.has(row.subject_id)) return "Agents";
  return ROLE_KIND[row.role] ?? "Viewers";
}

function byKindOf(rows: ActiveRow[], agents: Set<number>): Record<CountedAs, number> {
  const byKind = Object.fromEntries(COUNTED_AS.map((k) => [k, 0])) as Record<CountedAs, number>;
  for (const r of rows) byKind[countedAs(r, agents)]++;
  return byKind;
}

/** The month's active users: how many, by role. One query after another: a count holds at most two connections. */
export async function activeUsers(now: Date, before: Date = now): Promise<{ count: number; byKind: Record<CountedAs, number> }> {
  const rows = await activeRows(monthStart(now), before);
  const agents = await deskAgentSet();
  return { count: rows.length, byKind: byKindOf(rows, agents) };
}

/**
 * "Who counted" (design A6): the month so far, from ONE read, so the
 * count, the chips and the list agree. Names stay in the workspace, for
 * its admins. Most recent first.
 */
export async function activeSummary(now: Date): Promise<{ count: number; byKind: Record<CountedAs, number>; people: PlanPerson[] }> {
  const rows = await activeRows(monthStart(now), new Date(now.getTime() + 1));
  const agents = await deskAgentSet();
  const people = rows
    .map((r) => {
      const as = countedAs(r, agents);
      const detail = r.kind === "portal" ? "Customer portal" : as === "Agents" && ROLE_KIND[r.role] ? `${ROLE_KIND[r.role].slice(0, -1)} in CompassDocs` : "";
      return { name: r.name || "Unnamed", countedAs: as.slice(0, -1), detail, lastAt: r.last_at };
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt) || a.name.localeCompare(b.name));
  return { count: rows.length, byKind: byKindOf(rows, agents), people };
}

/** The people alone (the CSV). */
export async function activePeople(now: Date): Promise<PlanPerson[]> {
  return (await activeSummary(now)).people;
}

// --- AI -----------------------------------------------------------------------------------------

export interface AiCall {
  feature: AiFeature;
  userId?: number | null;
  model: string;
  tokens: ClaudeTokens;
  /** A price already worked out (another provider): else the price list's for the model. */
  costUsd?: number;
}

const money = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

/**
 * Is an AI request metered against the plan? Only on the platform's key
 * (cloud mode's ANTHROPIC_API_KEY, lib/ai-config "platform"): an admin's
 * own key, or another provider, is theirs to pay, so it is neither counted
 * nor capped. `desk`: Claude in the desk (always Anthropic); `chat`: Ask,
 * Write and Proofread (the configured provider).
 */
export async function aiMetered(path: "chat" | "desk"): Promise<boolean> {
  if (!isCloud()) return false;
  const { getAiKeySource, getAiProvider } = await import("./ai-config");
  if ((await getAiKeySource()) !== "platform") return false;
  return path === "desk" || (await getAiProvider()) === "anthropic";
}

/** Record one metered AI request outside the desk (cloud mode only). Never throws. */
export async function recordAiUsage(call: AiCall, at: Date = new Date()): Promise<void> {
  if (!isCloud()) return;
  const t = call.tokens;
  const cost = call.costUsd ?? estimateCostUsd(call.model, t);
  try {
    await hq(
      `INSERT INTO ai_usage (at, feature, user_id, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [at, call.feature, call.userId ?? null, call.model.slice(0, 80), t.input, t.output, t.cacheRead, t.cacheWrite, money(cost)]
    );
  } catch {
    /* the answer was given; a lost ledger row is a cent, not a failure */
  }
}

/** How long an unsettled reservation counts (a request that never came back stops holding the cap). */
const RESERVATION_MS = 10 * 60_000;

/**
 * Admit a metered AI request outside the desk (chatComplete): refused with
 * AiPausedError while the month's cap is reached, else its most it can
 * cost (`reserveUsd`: the prompt and the whole output budget at the price
 * list) is reserved in ai_usage before the request goes, under a lock, and
 * the check counts every reservation in flight. So requests at the same
 * time can't all slip under the cap: the month ends over the cap by at
 * most the one request admitted just before it was reached. Returns the
 * reservation's id (settleAi), or null when nothing is metered (no plan).
 */
export async function admitAi(req: { feature: AiFeature; userId?: number | null; model: string; reserveUsd: number }, now: Date = new Date()): Promise<number | null> {
  if (!isCloud()) return null;
  const state = await cloudPlanState();
  if (!state) return null;
  const choice = await getAiSpending();
  return withTx(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('plan-ai-admit'))");
    if (choice.spending !== "keep") {
      const month = await aiMonth(now, undefined, { reserved: true, client });
      if (aiSpend(month.total, state.plan.aiAllowanceUsd, choice.spending, choice.capUsd).paused) throw new AiPausedError(nextMonthStartLabel(now));
    }
    const r = await client.query<{ id: string }>(
      `INSERT INTO ai_usage (at, feature, user_id, model, cost_usd, reserved) VALUES ($1, $2, $3, $4, $5, true) RETURNING id`,
      [now, req.feature, req.userId ?? null, req.model.slice(0, 80), money(Math.max(0, req.reserveUsd))]
    );
    return Number(r.rows[0].id);
  });
}

/** Replace a reservation with what the request used; null (it failed, nothing known) removes it. Never throws. */
export async function settleAi(id: number, call: Pick<AiCall, "model" | "tokens" | "costUsd"> | null): Promise<void> {
  try {
    if (!call) {
      await hq("DELETE FROM ai_usage WHERE id = $1 AND reserved", [id]);
      return;
    }
    const t = call.tokens;
    await hq(
      `UPDATE ai_usage SET model = $2, input_tokens = $3, output_tokens = $4, cache_read_tokens = $5, cache_write_tokens = $6, cost_usd = $7, reserved = false WHERE id = $1`,
      [id, call.model.slice(0, 80), t.input, t.output, t.cacheRead, t.cacheWrite, money(call.costUsd ?? estimateCostUsd(call.model, t))]
    );
  } catch {
    /* the reservation stops counting after RESERVATION_MS */
  }
}

export interface AiMonth {
  total: number;
  byFeature: Record<AiFeature, number>;
  deskTurns: number;
  askAnswers: number;
}

/**
 * AI dollars in `now`'s month (UTC) before `before`: the metered rows of
 * the desk's ledger (hd_claude_usage.plan_metered) plus ai_usage, by
 * feature. `reserved` (the cap's check) also counts what requests in flight
 * reserved (a desk turn's running row, an unsettled ai_usage row) for
 * RESERVATION_MS; counts and pages never do.
 */
export async function aiMonth(now: Date, before: Date = new Date(now.getTime() + 1), opts: { reserved?: boolean; client?: Parameters<typeof hq>[2] } = {}): Promise<AiMonth> {
  const start = `${monthStart(now)}T00:00:00Z`;
  const live = opts.reserved === true;
  const since = new Date(Date.now() - RESERVATION_MS);
  const desk = await hqOne<{ usd: string; turns: string }>(
    `SELECT coalesce(sum(cost_usd), 0) AS usd, count(*) FILTER (WHERE stop_reason <> 'running') AS turns FROM hd_claude_usage
      WHERE at >= $1 AND at < $2 AND plan_metered AND (stop_reason <> 'running' OR ($3 AND at > $4))`,
    [start, before, live, since],
    opts.client
  );
  const rest = await hq<{ feature: string; usd: string; n: string }>(
    `SELECT feature, coalesce(sum(cost_usd), 0) AS usd, count(*) FILTER (WHERE NOT reserved) AS n FROM ai_usage
      WHERE at >= $1 AND at < $2 AND (NOT reserved OR ($3 AND at > $4)) GROUP BY feature`,
    [start, before, live, since],
    opts.client
  );
  const byFeature = Object.fromEntries(AI_FEATURES.map((f) => [f, 0])) as Record<AiFeature, number>;
  byFeature.desk = Number(desk?.usd ?? 0);
  let askAnswers = 0;
  for (const r of rest) {
    if ((AI_FEATURES as readonly string[]).includes(r.feature)) byFeature[r.feature as AiFeature] += Number(r.usd);
    if (r.feature === "ask") askAnswers = Number(r.n);
  }
  for (const f of AI_FEATURES) byFeature[f] = money(byFeature[f]);
  return { total: money(AI_FEATURES.reduce((s, f) => s + byFeature[f], 0)), byFeature, deskTurns: Number(desk?.turns ?? 0), askAnswers };
}

export interface AiSpendingChoice {
  spending: AiSpending;
  capUsd: number | null;
}

/** The admin's choice (Decision 2: keep AI on, no cap, until someone chooses otherwise). */
export async function getAiSpending(): Promise<AiSpendingChoice> {
  const [s, c] = await Promise.all([getSetting(AI_SPENDING_SETTING), getSetting(AI_CAP_SETTING)]);
  const spending: AiSpending = s === "stop" || s === "cap" ? s : "keep";
  const cap = c !== undefined && c !== "" && Number.isFinite(Number(c)) ? Number(c) : null;
  return { spending, capUsd: spending === "cap" ? cap : null };
}

export async function setAiSpending(choice: AiSpendingChoice): Promise<void> {
  await setSetting(AI_SPENDING_SETTING, choice.spending);
  await setSetting(AI_CAP_SETTING, choice.capUsd === null ? "" : String(choice.capUsd));
}

/** The month's AI spending against the plan and the cap; null without a plan. */
export async function aiSpendNow(now: Date = new Date(), state?: PlanState | null): Promise<(AiSpendView & { month: AiMonth }) | null> {
  const s = state === undefined ? await cloudPlanState() : state;
  if (!s) return null;
  const [month, saved] = await Promise.all([aiMonth(now), getAiSpending()]);
  // 1.24.0: a trial stops at the allowance whatever was chosen (spendingInForce).
  const choice = spendingInForce(saved, s.plan);
  return { ...aiSpend(month.total, s.plan.aiAllowanceUsd, choice.spending, choice.capUsd), month };
}

/**
 * Why an AI request is refused: the cap is reached for this month (design
 * D3). Its message is the pause without an audience: the screens add
 * "Admins can raise…" or "Ask an admin…" for whoever reads it (AiPlanLine).
 */
export class AiPausedError extends Error {
  readonly until: string;
  constructor(until: string) {
    super(`AI is paused until ${until}: this workspace reached its monthly AI limit.`);
    this.name = "AiPausedError";
    this.until = until;
  }
}

/** The pause, in words: everyone sees it (it names no amount); admins also read where to raise it. */
export function aiPausedSentence(until: string, admin: boolean): string {
  return `AI is paused until ${until}: this workspace reached its monthly AI limit. ${admin ? "Admins can raise the limit in Plan & usage." : "Ask an admin if you need it sooner."}`;
}

/**
 * Before a metered AI request (the desk's turns; aiPlanStatus): null when
 * it may go ahead, else when AI starts again ("1 Dec"). Only a cloud
 * workspace with a plan, on the platform's key, with a cap reached is ever
 * paused; reservations in flight count. Anything that fails here lets the
 * request through (the cap is a spending choice, not a security control).
 */
export async function aiGate(now: Date = new Date(), path: "chat" | "desk" = "desk"): Promise<{ until: string } | null> {
  if (!isCloud()) return null;
  try {
    const saved = await getAiSpending();
    // A trial is capped whatever was chosen (1.24.0), so "keep" alone no longer means no cap: the plan (memoised for 30 seconds) decides.
    const state = await cloudPlanState();
    if (!state) return null;
    const choice = spendingInForce(saved, state.plan);
    if (choice.spending === "keep") return null;
    if (!(await aiMetered(path))) return null;
    const month = await aiMonth(now, undefined, { reserved: true });
    return aiSpend(month.total, state.plan.aiAllowanceUsd, choice.spending, choice.capUsd).paused ? { until: nextMonthStartLabel(now) } : null;
  } catch {
    return null;
  }
}

/** aiGate as a throw. */
export async function assertAiAllowed(now: Date = new Date(), path: "chat" | "desk" = "chat"): Promise<void> {
  const g = await aiGate(now, path);
  if (g) throw new AiPausedError(g.until);
}

// --- Storage ------------------------------------------------------------------------------------

export interface StorageCount {
  /** What counts (Decision 4). */
  bytes: number;
  areas: { files: number; documents: number; helpdesk: number };
  /** Shown, never counted. */
  notCounted: { exports: number };
}

/** Pure: the areas from the raw sums (files are the store's total less the desk's, which count under Helpdesk). */
export function storageAreas(raw: { storeBytes: number; deskFileBytes: number; docTextBytes: number; deskTextBytes: number; exportBytes: number }): StorageCount {
  const desk = Math.max(0, raw.deskFileBytes) + Math.max(0, raw.deskTextBytes);
  const files = Math.max(0, raw.storeBytes - Math.max(0, raw.deskFileBytes));
  const documents = Math.max(0, raw.docTextBytes);
  return { bytes: files + documents + desk, areas: { files, documents, helpdesk: desk }, notCounted: { exports: Math.max(0, raw.exportBytes) } };
}

/**
 * The stored files' bytes: the store's listing, which yields only file keys
 * (uploads, desk imports). Never FileStore.usage(): in blob mode that sums
 * every blob in the container, workspace exports included (exportStore()
 * shares it), which is what the account bills, not what the plan counts.
 */
export async function storedFileBytes(store: Pick<FileStore, "list">): Promise<number> {
  let bytes = 0;
  for await (const f of store.list()) bytes += f.size;
  return bytes;
}

/** Count storage now (a failure throws: the count fails rather than saving a 0). */
export async function countStorage(store?: Pick<FileStore, "list">): Promise<StorageCount> {
  const files = store ?? (await import("./file-store")).fileStore();
  const [storeBytes, sums] = await Promise.all([
    storedFileBytes(files),
    hqOne<{ desk_files: string; doc_text: string; desk_text: string; exports: string }>(
      `SELECT
         (SELECT coalesce(sum(size), 0) FROM hd_attachments) AS desk_files,
         (SELECT coalesce(sum(octet_length(title) + octet_length(coalesce(summary, '')) + octet_length(content)), 0) FROM documents)
           + (SELECT coalesce(sum(octet_length(title) + octet_length(content)), 0) FROM doc_versions) AS doc_text,
         (SELECT coalesce(sum(octet_length(body)), 0) FROM hd_messages) + (SELECT coalesce(sum(size), 0) FROM hd_message_html) AS desk_text,
         (SELECT coalesce(sum(size), 0) FROM workspace_exports WHERE status = 'ready') AS exports`
    ),
  ]);
  return storageAreas({
    storeBytes: storeBytes,
    deskFileBytes: Number(sums?.desk_files ?? 0),
    docTextBytes: Number(sums?.doc_text ?? 0),
    deskTextBytes: Number(sums?.desk_text ?? 0),
    exportBytes: Number(sums?.exports ?? 0),
  });
}

// --- The daily count -----------------------------------------------------------------------------

export interface DailyCounts {
  day: string;
  countedAt: string;
  plan: string;
  agents: number;
  activeUsers: number;
  storageBytes: number;
  storage: StorageCount;
  aiUsd: number;
  ai: Record<AiFeature, number>;
  /** 1.24.0: messages sent on the day, up to `asOf` (countEmail). */
  email: number;
}

/**
 * The emails the workspace sent on `asOf`'s UTC day, up to `asOf` (1.24.0):
 * messages the outbox marked sent (Azure Communication Services and
 * Microsoft 365, which is how a CompassDocs Cloud workspace sends). The
 * outbox keeps a sent message's row (never its body) for 30 days, and only
 * today and yesterday are ever counted, so the day's rows are all there.
 * A test send made on the spot, and mail sent by SMTP, leave no row and are
 * not counted. A day's own count, not the month's: the month to date would
 * need rows older than the outbox keeps.
 */
export async function countEmail(asOf: Date, client?: Parameters<typeof hq>[2]): Promise<number> {
  const monthOf = new Date(asOf.getTime() - 1);
  const start = `${dayKey(monthOf)}T00:00:00Z`;
  const r = await hq<{ n: number }>("SELECT count(*)::int AS n FROM mail_outbox WHERE status = 'sent' AND sent_at >= $1 AND sent_at < $2", [start, asOf.toISOString()], client);
  return Number(r[0]?.n ?? 0);
}

/**
 * Count `day` as of `asOf`: the month's active users and AI before `asOf`
 * (so a day counted after it ended is that day's final count), agents and
 * storage as they are now. All or nothing: any part that fails fails the
 * count (the run retries), so a partial count is never saved or sent. One
 * read after another, so a count holds at most two pool connections.
 */
export async function countUsage(state: PlanState, asOf: Date, opts: { store?: Pick<FileStore, "list"> } = {}): Promise<DailyCounts> {
  const { countDeskAgents } = await import("./helpdesk/roles-agents");
  const monthOf = new Date(asOf.getTime() - 1);
  const agents = await countDeskAgents();
  const users = await activeUsers(monthOf, asOf);
  const storage = await countStorage(opts.store);
  const ai = await aiMonth(monthOf, asOf);
  const email = await countEmail(asOf);
  return {
    day: dayKey(monthOf),
    countedAt: new Date().toISOString(),
    plan: state.plan.name,
    agents,
    activeUsers: users.count,
    storageBytes: storage.bytes,
    storage,
    aiUsd: ai.total,
    ai: ai.byFeature,
    email,
  };
}

/** Write a day's counts (replacing an earlier count of the same day). */
export async function saveCounts(c: DailyCounts, client?: Parameters<typeof hq>[2]): Promise<void> {
  await hq(
    `INSERT INTO plan_usage_daily (day, counted_at, plan, agents, active_users, storage_bytes, storage, ai_usd, ai, email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (day) DO UPDATE SET counted_at = EXCLUDED.counted_at, plan = EXCLUDED.plan, agents = EXCLUDED.agents,
       active_users = EXCLUDED.active_users, storage_bytes = EXCLUDED.storage_bytes, storage = EXCLUDED.storage,
       ai_usd = EXCLUDED.ai_usd, ai = EXCLUDED.ai, email = EXCLUDED.email`,
    [c.day, c.countedAt, c.plan, c.agents, c.activeUsers, c.storageBytes, JSON.stringify(c.storage), c.aiUsd, JSON.stringify(c.ai), c.email ?? 0],
    client
  );
}

export interface DailyRow {
  day: string;
  counted_at: string;
  plan: string;
  agents: number;
  active_users: number;
  storage_bytes: number;
  storage: StorageCount;
  ai_usd: number;
  ai: Record<AiFeature, number>;
  /** 1.24.0: emails sent on the day (0 for a day counted before). */
  email?: number;
  reported_at: string | null;
  reported_counted_at: string | null;
  report_attempts: number;
  report_error: string;
}

function toDaily(r: Record<string, unknown>): DailyRow {
  return {
    ...(r as unknown as DailyRow),
    day: String(r.day).slice(0, 10),
    agents: Number(r.agents),
    active_users: Number(r.active_users),
    storage_bytes: Number(r.storage_bytes),
    ai_usd: Number(r.ai_usd),
    email: Number(r.email ?? 0),
  };
}

/** The latest counted day up to `upTo` (today), or null. */
export async function latestCounts(upTo: Date = new Date()): Promise<DailyRow | null> {
  const r = await hqOne<Record<string, unknown>>("SELECT *, to_char(day, 'YYYY-MM-DD') AS day FROM plan_usage_daily WHERE day <= $1 ORDER BY plan_usage_daily.day DESC LIMIT 1", [dayKey(upTo)]);
  return r ? toDaily(r) : null;
}

/** Days in a range, oldest first. */
export async function countsBetween(from: string, to: string, client?: Parameters<typeof hq>[2]): Promise<DailyRow[]> {
  const rows = await hq<Record<string, unknown>>("SELECT *, to_char(day, 'YYYY-MM-DD') AS day FROM plan_usage_daily WHERE day >= $1 AND day <= $2 ORDER BY plan_usage_daily.day", [from, to], client);
  return rows.map(toDaily);
}

/** Pure: a meter's six-month trend from the kept days (one value a month: its final count; agents its highest). */
export function trendFrom(rows: Pick<DailyRow, "day" | "agents" | "active_users" | "storage_bytes" | "ai_usd">[], key: MeterKey, now: Date): TrendPoint[] {
  const current = monthKey(now);
  return lastMonths(now, 6).map((m) => {
    const inMonth = rows.filter((r) => r.day.slice(0, 7) === m).sort((a, b) => a.day.localeCompare(b.day));
    if (!inMonth.length) return { month: m, value: null, partial: m === current };
    const last = inMonth[inMonth.length - 1];
    const value =
      key === "agents" ? Math.max(...inMonth.map((r) => r.agents)) : key === "users" ? last.active_users : key === "storage" ? Math.round((last.storage_bytes / GB) * 10) / 10 : Math.round(last.ai_usd * 100) / 100;
    return { month: m, value, partial: m === current };
  });
}

/** Forget counts, activity and AI rows older than HISTORY_MONTHS. */
export async function purgeHistory(now: Date, client?: Parameters<typeof hq>[2]): Promise<void> {
  const cutoff = `${monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (HISTORY_MONTHS - 1), 1)))}-01`;
  await hq("DELETE FROM plan_usage_daily WHERE day < $1", [cutoff], client);
  await hq("DELETE FROM plan_active_users WHERE month < $1", [cutoff], client);
  await hq("DELETE FROM ai_usage WHERE at < $1", [cutoff], client);
  await hq("DELETE FROM plan_notices WHERE month < $1", [cutoff], client);
  await hq("DELETE FROM plan_banner_dismissals WHERE month < $1", [cutoff], client);
}

// --- Readings, banners and the threshold email -----------------------------------------------

/** The four meters' readings from a day's counts (and the AI view, which carries the cap). */
export function readingsFrom(state: PlanState, c: { agents: number; active_users: number; storage_bytes: number }, ai: AiSpendView): MeterReading[] {
  const p = state.plan;
  return [
    { key: "agents", value: c.agents, limit: p.agentsMax, state: agentsState(c.agents, p) },
    { key: "users", value: c.active_users, limit: p.activeUsersLimit, state: meterState(c.active_users, p.activeUsersLimit, { bufferPct: p.bufferPct }) },
    {
      key: "storage",
      value: Math.round((c.storage_bytes / GB) * 10) / 10,
      limit: p.storageGb,
      state: p.storageGb === null ? "normal" : c.storage_bytes > p.storageGb * GB ? "over" : meterState(c.storage_bytes / GB, p.storageGb, { buffer: false }),
    },
    { key: "ai", value: ai.spentUsd, limit: ai.allowanceUsd, state: aiState(ai) },
  ];
}

/** The workspace's name as the banners say it. */
export async function workspaceName(): Promise<string> {
  try {
    const { getAppSettings } = await import("./settings-store");
    return (await getAppSettings()).company_name || "This workspace";
  } catch {
    return "This workspace";
  }
}

/** What an admin's banners say now: the latest counts, the AI as it stands, less their dismissals. */
export async function noticesFor(userId: number, now: Date = new Date()): Promise<PlanNotice[]> {
  const state = await cloudPlanState();
  if (!state) return [];
  const [latest, ai, name, dismissed] = await Promise.all([
    latestCounts(now),
    aiSpendNow(now, state),
    workspaceName(),
    hq<{ meter: string; threshold: string; month: string }>(
      "SELECT meter, threshold, to_char(month, 'YYYY-MM') AS month FROM plan_banner_dismissals WHERE user_id = $1 AND month = $2",
      [userId, monthStart(now)]
    ),
  ]);
  if (!ai) return [];
  const month = monthKey(now);
  const counts = latest && latest.day.slice(0, 7) === month ? latest : { agents: latest?.agents ?? 0, active_users: 0, storage_bytes: latest?.storage_bytes ?? 0 };
  const readings = readingsFrom(state, counts, ai);
  return visibleNotices(readings, { workspace: name, plan: state.plan, month, ai, storageBytes: counts.storage_bytes }, dismissed.map((d) => `${d.month}:${d.meter}:${d.threshold}`));
}

/** Dismiss banners for one admin this month (each a meter and threshold). */
export async function dismissNotices(userId: number, items: { meter: MeterKey; threshold: Threshold }[], now: Date = new Date()): Promise<void> {
  for (const i of items) {
    await hq(
      `INSERT INTO plan_banner_dismissals (user_id, month, meter, threshold) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [userId, monthStart(now), i.meter, i.threshold]
    );
  }
}

/** Who the threshold email goes to: the billing contact when one is named (the setting, else the licence's), else every active admin with an address (Decision 5). */
export async function warningRecipients(state: PlanState): Promise<{ email: string; userId: number | null }[]> {
  const named = billingContactFrom(await getSetting(BILLING_CONTACT_SETTING), state.plan.billingContact).email;
  if (named && validEmail(named)) {
    const u = await hqOne<{ id: number }>("SELECT id FROM users WHERE lower(email) = lower($1) AND status = 'active' LIMIT 1", [named]);
    return [{ email: named, userId: u?.id ?? null }];
  }
  const admins = await hq<{ id: number; email: string }>("SELECT id, email FROM users WHERE role = 'admin' AND status = 'active' AND email <> '' ORDER BY id");
  return admins.map((a) => ({ email: a.email, userId: a.id }));
}

/** Send the day's threshold email if anything new was reached (at most one a day). Returns the thresholds sent. */
export async function sendThresholdEmail(state: PlanState, c: DailyRow, now: Date = new Date()): Promise<PlanNotice[]> {
  const ai = await aiSpendNow(now, state);
  if (!ai) return [];
  const month = monthKey(now);
  if (c.day.slice(0, 7) !== month) return [];
  const sentRows = await hq<{ meter: string; threshold: string; month: string; sent_at: string }>(
    "SELECT meter, threshold, to_char(month, 'YYYY-MM') AS month, sent_at FROM plan_notices WHERE month = $1",
    [monthStart(now)]
  );
  // Never more than one a day.
  if (sentRows.some((r) => dayKey(new Date(r.sent_at)) === dayKey(now))) return [];
  const name = await workspaceName();
  const readings = readingsFrom(state, c, ai);
  const fresh = thresholdsToEmail(readings, { workspace: name, plan: state.plan, month, ai, storageBytes: c.storage_bytes }, sentRows.map((r) => `${r.month}:${r.meter}:${r.threshold}`));
  if (!fresh.length) return [];
  const recipients = await warningRecipients(state);
  // Claim first, so two replicas can't both send it.
  const claimed = await withTx(async (client) => {
    const won: PlanNotice[] = [];
    for (const n of fresh) {
      const r = await client.query(
        "INSERT INTO plan_notices (month, meter, threshold, recipients, sent_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING meter",
        [monthStart(now), n.meter, n.threshold, recipients.length, now]
      );
      if (r.rowCount) won.push(n);
    }
    return won;
  });
  if (!claimed.length || !recipients.length) return claimed;
  try {
    const { renderEmail } = await import("./email-templates");
    const { sendMail } = await import("./mailer");
    const { mailOrigin } = await import("./workspace-origin");
    const origin = await mailOrigin();
    const p = state.plan;
    const vars = {
      headline: thresholdHeadline(claimed[0], name, p.name),
      notices: claimed.map((n) => `**${n.lead}** ${n.rest}`).join("\n\n"),
      meters: meterLines(p, c, ai).join("\n"),
      plan_name: planLabel(p.name),
      plan_url: `${origin}/admin/plan`,
      restart_date: `1 ${new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" })}`,
    };
    for (const r of recipients) {
      const mail = await renderEmail("plan_usage_threshold", vars, origin, { ...(r.userId ? { recipientUserId: r.userId } : { recipientEmail: r.email }), manageLink: false });
      await sendMail([r.email], mail.subject, mail.text, mail.html, undefined, undefined, { kind: "plan_usage" });
    }
  } catch (e) {
    const { logEvent } = await import("./log");
    logEvent("warn", "plan.threshold_email_failed", { message: e instanceof Error ? e.message.split("\n")[0] : String(e) });
  }
  return claimed;
}

function thresholdHeadline(n: PlanNotice, name: string, plan: CloudPlan["name"]): string {
  const what: Record<MeterKey, string> = { agents: "agents", users: "active users", storage: "storage", ai: "AI allowance" };
  const where = n.threshold === "80" ? "is at 80% of" : n.threshold === "past" ? "is past the buffer of" : n.threshold === "paused" ? "has paused AI under" : "is over";
  return `${name} ${where} its ${planLabel(plan)} plan's ${what[n.meter]}`;
}

type CloudPlan = PlanState["plan"];

function meterLines(p: CloudPlan, c: Pick<DailyRow, "agents" | "active_users" | "storage_bytes">, ai: AiSpendView): string[] {
  const { usd, gb } = PLAN_FMT;
  return [
    `- Active users: ${c.active_users.toLocaleString("en-US")}${p.activeUsersLimit !== null ? ` of ${p.activeUsersLimit.toLocaleString("en-US")}` : ""}`,
    `- AI allowance: ${usd(ai.spentUsd)}${ai.allowanceUsd !== null ? ` of ${usd(ai.allowanceUsd)}` : ""}`,
    `- Storage: ${gb(c.storage_bytes)}${p.storageGb !== null ? ` of ${p.storageGb} GB` : ""}`,
    `- Agents: ${c.agents} of ${p.agentsIncluded} included${p.agentsMax !== null ? ` (up to ${p.agentsMax})` : ""}`,
  ];
}

const PLAN_FMT = {
  usd: (n: number) => `$${(Math.round(n * 100) / 100).toFixed(2)}`,
  gb: (b: number) => `${(Math.round((b / GB) * 10) / 10).toLocaleString("en-US")} GB`,
};

// --- The run --------------------------------------------------------------------------------------

export interface TickResult {
  counted: string[];
  emailed: number;
  /** When to run again (ms). */
  nextInMs: number;
  /** Another replica held the count's lock: it counts, this one did nothing. */
  skipped?: boolean;
}

/** How soon to look again when another replica was counting. */
const SKIPPED_RETRY_MS = 15 * 60_000;

/**
 * Run `fn` holding the count's advisory lock, or don't run it at all: the
 * lock is TRIED (pg_try_advisory_xact_lock), never waited for, so a replica
 * (or a page) never parks a pool connection behind another's count. The
 * lock's transaction is the `client`; the count's reads go through the
 * pool one at a time, and its writes through `client`.
 */
async function withCountLock(fn: (client: Parameters<typeof hq>[2]) => Promise<void>): Promise<boolean> {
  return withTx(async (client) => {
    const r = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_xact_lock(hashtext('plan-usage')) AS ok");
    if (!r.rows[0]?.ok) return false;
    await fn(client);
    return true;
  });
}

const T = globalThis as unknown as { __compassPlanTick?: Promise<TickResult> | null; __compassPlanKick?: number };

/**
 * One run: count today (if not counted within COUNT_EVERY_MS) and finish
 * yesterday (if its last count was before midnight), forget what is past
 * 13 months, send a threshold email if one is due, then report to the
 * console. One run at a time in a process (a second call shares the first's
 * result), and across replicas under a tried lock: the replica that holds
 * it counts, the others skip.
 */
export function planUsageTick(now: Date = new Date(), opts: { report?: boolean; store?: Pick<FileStore, "list"> } = {}): Promise<TickResult> {
  if (T.__compassPlanTick) return T.__compassPlanTick;
  const run = runTick(now, opts).finally(() => {
    T.__compassPlanTick = null;
  });
  T.__compassPlanTick = run;
  return run;
}

async function runTick(now: Date, opts: { report?: boolean; store?: Pick<FileStore, "list"> }): Promise<TickResult> {
  const state = await cloudPlanState();
  if (!state) return { counted: [], emailed: 0, nextInMs: COUNT_EVERY_MS };
  const counted: string[] = [];
  const today = dayKey(now);
  const midnight = new Date(`${today}T00:00:00Z`);
  const yesterday = dayKey(new Date(midnight.getTime() - 1));
  const held = await withCountLock(async (client) => {
    const rows = await countsBetween(yesterday, today, client);
    const y = rows.find((r) => r.day === yesterday);
    const t = rows.find((r) => r.day === today);
    if (y && new Date(y.counted_at) < midnight) {
      await saveCounts(await countUsage(state, midnight, opts), client);
      counted.push(yesterday);
    }
    if (!t || now.getTime() - new Date(t.counted_at).getTime() >= COUNT_EVERY_MS) {
      await saveCounts(await countUsage(state, now, opts), client);
      counted.push(today);
    }
    if (counted.length) await purgeHistory(now, client);
  });
  if (!held) return { counted: [], emailed: 0, nextInMs: SKIPPED_RETRY_MS, skipped: true };
  let emailed = 0;
  const latest = await latestCounts(now);
  if (latest) emailed = (await sendThresholdEmail(state, latest, now)).length;
  let nextInMs = COUNT_EVERY_MS;
  if (opts.report !== false) {
    const { reportPendingUsage } = await import("./plan-report");
    const r = await reportPendingUsage(state);
    nextInMs = Math.min(COUNT_EVERY_MS, r.nextInMs);
  }
  // The first count after midnight UTC: the day's final count is taken a few minutes into the next.
  const toMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5) - now.getTime();
  return { counted, emailed, nextInMs: Math.max(60_000, Math.min(nextInMs, toMidnight)) };
}

/** How often a page may start a count (when today has none). */
const KICK_EVERY_MS = 5 * 60_000;

/**
 * The Plan & usage page reads the latest SAVED count and never waits for a
 * new one: when today has none, a count starts in the background (at most
 * one running, and at most one started per KICK_EVERY_MS), and the next
 * visit shows it. Returns whether one was started.
 */
export async function ensureCounted(now: Date = new Date()): Promise<boolean> {
  const latest = await latestCounts(now);
  if (latest && latest.day === dayKey(now)) return false;
  if (T.__compassPlanTick || (T.__compassPlanKick && Date.now() - T.__compassPlanKick < KICK_EVERY_MS)) return false;
  T.__compassPlanKick = Date.now();
  void planUsageTick(now, { report: false }).catch(async (e) => {
    const { logEvent } = await import("./log");
    logEvent("warn", "plan.count_failed", { message: e instanceof Error ? e.message.split("\n")[0] : String(e) });
  });
  return true;
}

/** Tests: forget the in-process run and the last page's start. */
export function resetPlanTickForTests(): void {
  T.__compassPlanTick = null;
  T.__compassPlanKick = undefined;
}

const S = globalThis as unknown as { __compassPlanJob?: boolean };

/** Start counting (instrumentation, cloud mode): shortly after start, then by planUsageTick's next. Stops with the drain. */
export function startPlanUsage(): void {
  if (!isCloud() || S.__compassPlanJob) return;
  S.__compassPlanJob = true;
  void (async () => {
    const { after, runJob } = await import("./shutdown");
    const schedule = (ms: number) =>
      after(ms, () =>
        runJob("plan-usage", async () => {
          let next = COUNT_EVERY_MS;
          try {
            next = (await planUsageTick()).nextInMs;
          } catch (e) {
            const { logEvent } = await import("./log");
            logEvent("warn", "plan.count_failed", { message: e instanceof Error ? e.message.split("\n")[0] : String(e) });
            next = 15 * 60_000;
          } finally {
            schedule(next);
          }
        })
      );
    schedule(20_000 + Math.round(Math.random() * 20_000));
  })();
}

// --- The overview (Plan & usage) ------------------------------------------------------------

/** Everything the Plan & usage page shows (null without a plan). */
export async function planOverview(now: Date = new Date()): Promise<PlanOverview | null> {
  const resolution = await (await import("./plan")).planResolution();
  const state = resolution.state;
  if (!state) return null;
  // The latest saved count; a missing one for today is started in the background, never waited for.
  await ensureCounted(now).catch(() => false);
  const from = `${lastMonths(now, 6)[0]}-01`;
  const [rows, ai, users, name, contact] = await Promise.all([
    countsBetween(from, dayKey(now)),
    aiSpendNow(now, state),
    activeUsers(now, new Date(now.getTime() + 1)),
    workspaceName(),
    getSetting(BILLING_CONTACT_SETTING),
  ]);
  if (!ai) return null;
  const p = state.plan;
  const latest = rows.length ? rows[rows.length - 1] : null;
  const month = monthKey(now);
  const thisMonth = latest && latest.day.slice(0, 7) === month;
  const counts = {
    agents: latest?.agents ?? 0,
    active_users: thisMonth ? latest!.active_users : users.count,
    storage_bytes: latest?.storage_bytes ?? 0,
  };
  const readings = readingsFrom(state, counts, ai);
  const byKey = Object.fromEntries(readings.map((r) => [r.key, r])) as Record<MeterKey, MeterReading>;
  const lastMonthKey = monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
  const lastMonthRows = rows.filter((r) => r.day.slice(0, 7) === lastMonthKey);
  const storage = (latest?.storage as StorageCount | undefined) ?? { bytes: 0, areas: { files: 0, documents: 0, helpdesk: 0 }, notCounted: { exports: 0 } };
  const capOf = (limit: number | null, buffer: boolean) => (limit === null ? null : buffer ? bufferCap(limit, p.bufferPct) : Math.round(limit * (1 + p.bufferPct / 100) * 100) / 100);
  const meter = (key: MeterKey, limit: number | null, buffer: boolean) => ({
    key,
    value: byKey[key].value,
    limit,
    cap: capOf(limit, buffer),
    state: byKey[key].state,
    trend: trendFrom(rows, key, now),
  });
  const cat = PLAN_CATALOGUE[p.name];
  const { envBaseOrigin } = await import("./workspace-origin");
  return {
    workspace: { name, id: (await import("./plan")).workspaceId(), address: (envBaseOrigin() ?? "").replace(/^https?:\/\//, "") },
    plan: { ...p, label: planLabel(p.name), priceUsd: p.priceUsd ?? cat.priceUsd, next: cat.next },
    countedAt: latest?.counted_at ?? null,
    month,
    nextMonthStart: nextMonthStartLabel(now),
    meters: {
      agents: meter("agents", p.agentsMax, true),
      users: meter("users", p.activeUsersLimit, true),
      storage: meter("storage", p.storageGb, false),
      ai: meter("ai", p.aiAllowanceUsd, false),
    },
    agents: { used: counts.agents, included: p.agentsIncluded, max: p.agentsMax, holdAt: agentHoldAt(p), extra: extraAgents(counts.agents, p) },
    users: { byKind: users.byKind },
    storage: { ...storage, limitBytes: p.storageGb === null ? null : p.storageGb * GB, steps: storageSteps(storage.bytes, p.storageGb) },
    ai: {
      ...ai,
      byFeature: ai.month.byFeature,
      details: { deskTurns: ai.month.deskTurns, askAnswers: ai.month.askAnswers },
      lastMonthUsd: lastMonthRows.length ? Number(lastMonthRows[lastMonthRows.length - 1].ai_usd) : 0,
      paceUsd: aiPace(ai.spentUsd, now),
    },
    trial: trialView(p, now),
    ...(() => {
      const c = billingContactFrom(contact, p.billingContact);
      return { billingContact: c.email, billingContactSource: c.source, licenseContact: c.licenseContact };
    })(),
    mismatch: resolution.mismatch,
  };
}

// --- AI entry points (design D1, D3) ------------------------------------------------------------

export interface AiPlanStatus {
  /** AI is paused until this day ("1 Dec"): everyone sees it, it names no amount. */
  pausedUntil: string | null;
  /** For the pause's words (design D3): the workspace, this month ("November") and the day AI starts again ("1 December"). */
  workspace: string;
  month: string;
  restartsOn: string;
  /** The viewer can open Plan & usage (the only people who see billing words, Decision 7). */
  admin: boolean;
  /** Past this month's allowance (admins only): "billed at cost +30%". */
  beyond: boolean;
}

/**
 * What the AI entry points say (the shells compute it once per page): null
 * outside cloud mode or without a plan. Cheap for everyone but admins: the
 * month's spending is read only when a cap is set, or for an admin's line.
 */
export async function aiPlanStatus(planAdmin: boolean, now: Date = new Date()): Promise<AiPlanStatus | null> {
  if (!isCloud()) return null;
  try {
    const state = await cloudPlanState();
    if (!state) return null;
    const choice = spendingInForce(await getAiSpending(), state.plan);
    const restart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const words = {
      workspace: await workspaceName(),
      month: monthName(monthKey(now)),
      restartsOn: `1 ${restart.toLocaleString("en-US", { month: "long", timeZone: "UTC" })}`,
    };
    // Only AI on the platform's key is the plan's: an admin's own key is never paused or billed here.
    const metered = await aiMetered("desk");
    if (!metered || (!planAdmin && choice.spending === "keep")) return { pausedUntil: null, admin: planAdmin, beyond: false, ...words };
    const view = await aiSpendNow(now, state);
    if (!view) return null;
    return {
      pausedUntil: view.paused ? nextMonthStartLabel(now) : null,
      admin: planAdmin,
      beyond: planAdmin && view.allowanceUsd !== null && view.allowanceUsd > 0 && view.spentUsd >= view.allowanceUsd,
      ...words,
    };
  } catch {
    return null;
  }
}
