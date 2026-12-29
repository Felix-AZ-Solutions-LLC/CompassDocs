// The one list of what waits on a person (1.29.10): policies to confirm,
// training to take, and requests to decide. Every part is read by its own
// feature's own query and shown only where that feature's page would show it
// to this person:
//   policies   licensed; listMyPolicies in the person's own reading scope.
//   training   licensed and training.read_own; their own assignments.
//   approvals  the helpdesk is licensed and helpdesk.request held; the
//              requests this person may decide (lib/helpdesk/approvals).
// Changes to documents wait for every reviewer, not for one person, so they
// are a line under the list, not rows of it.

import "server-only";
import { listMyPolicies, listMyTraining, readingMinutes, countOpenSuggestions, countPendingChangeRequests } from "./db";
import { spaceScopeFor, userHolds } from "./access";
import { featureEnabled } from "./ee";
import { getAppSettings } from "./settings-store";
import { daysLeft } from "./ack-due";
import { slideCount } from "./training";
import { setGroupLabel } from "./policy-sets";
import { helpdeskCapabilities } from "./helpdesk/access";
import { listMyApprovals } from "./helpdesk/approvals";
import { formatDate } from "./format";
import { byUrgency, type DoneItem, type TodoItem, type TodoKind } from "./todo-shared";
import type { SessionUser } from "./types";

export interface MyTodos {
  open: TodoItem[];
  done: DoneItem[];
  /** The kinds this person can have, whether or not one waits now. */
  kinds: TodoKind[];
  /** Changes to documents waiting in Review, for someone who reviews; 0 for anyone else. */
  reviews: number;
}

const NONE = { open: [] as TodoItem[], done: [] as DoneItem[] };

async function policies(user: SessionUser, tz: string, now: Date, date: (iso: string) => string): Promise<{ open: TodoItem[]; done: DoneItem[] }> {
  const rows = await listMyPolicies(user.id, await spaceScopeFor(user));
  const waiting = rows.filter((r) => r.state !== "confirmed");
  const minutes = await readingMinutes(waiting.map((r) => r.id));
  const label = new Map<string, string>();
  for (const name of new Set(rows.map((r) => r.set_names[0]).filter(Boolean))) {
    const mine = rows.filter((r) => r.set_names[0] === name);
    label.set(name, setGroupLabel(name, mine.filter((r) => r.state === "confirmed").length, mine.length));
  }
  const place = (r: (typeof rows)[number]) => (r.via_handbook ? `in ${r.via_handbook.title}` : r.space_name);
  // #confirm-reading: the card at the end of the document; the handbook reader has its own bar.
  const href = (r: (typeof rows)[number]) => (r.via_handbook ? `/handbooks/${r.via_handbook.id}/${r.id}#confirm-reading` : `/doc/${r.id}#confirm-reading`);
  return {
    open: waiting.map((r) => ({
      key: `policy:${r.id}`,
      kind: "policy",
      title: r.title,
      detail: [place(r), `${minutes.get(r.id) ?? 1} min`].filter(Boolean).join(" · "),
      href: href(r),
      action: "Read",
      due_at: r.due_at ? new Date(r.due_at).toISOString() : null,
      days_left: r.due_at ? daysLeft(r.due_at, now, tz) : null,
      overdue: r.state === "overdue",
      again: r.prior_acknowledged_at ? `Changed since you confirmed ${date(r.prior_acknowledged_at)}` : "",
      note: "",
      note_by: "",
      set: r.set_names[0] ? { name: r.set_names[0], label: label.get(r.set_names[0])!, position: r.set_position ?? 0 } : null,
    })),
    done: rows
      .filter((r) => r.state === "confirmed" && r.acknowledged_at)
      .map((r) => ({
        key: `policy:${r.id}`,
        kind: "policy",
        title: r.title,
        detail: [place(r), r.rev ? `v${r.rev}` : ""].filter(Boolean).join(" · "),
        href: href(r),
        done_at: new Date(r.acknowledged_at!).toISOString(),
        outcome: "Confirmed",
        certificate: null,
      })),
  };
}

async function training(user: SessionUser, tz: string, now: Date): Promise<{ open: TodoItem[]; done: DoneItem[] }> {
  const rows = await listMyTraining(user.id);
  return {
    open: rows
      .filter((r) => !r.completed_at)
      .map((r) => {
        const slides = slideCount(r.content);
        const at = Math.min(r.last_slide, slides);
        return {
          key: `training:${r.assignment_id}`,
          kind: "training",
          title: r.title,
          detail: at > 0 ? (at >= slides ? "ready to confirm" : `slide ${at + 1} of ${slides}`) : `${slides} ${slides === 1 ? "slide" : "slides"}`,
          href: `/training/take/${r.assignment_id}`,
          action: at > 0 ? "Continue" : "Start",
          due_at: r.due_at ? new Date(r.due_at).toISOString() : null,
          days_left: r.due_at ? daysLeft(r.due_at, now, tz) : null,
          overdue: r.due_at !== null && new Date(r.due_at).getTime() < now.getTime(),
          again: r.source === "recert" ? "Time to take it again" : "",
          note: r.note,
          note_by: r.note ? r.assigned_by : "",
          set: null,
        };
      }),
    done: rows
      .filter((r) => r.completed_at)
      .map((r) => ({
        key: `training:${r.assignment_id}`,
        kind: "training",
        title: r.title,
        detail: r.quiz_score !== null && r.quiz_total ? `quiz ${r.quiz_score} of ${r.quiz_total}` : "",
        href: `/training/take/${r.assignment_id}`,
        done_at: new Date(r.completed_at!).toISOString(),
        outcome: r.source === "waived" ? "Waived" : "Completed",
        certificate: r.source === "waived" ? null : `/training/certificate/${r.assignment_id}`,
      })),
  };
}

async function approvals(user: SessionUser, withDone: boolean): Promise<{ open: TodoItem[]; done: DoneItem[] }> {
  const [pending, decided] = await Promise.all([listMyApprovals(user, "pending", 200), withDone ? listMyApprovals(user, "decided", 50) : []]);
  const detail = (a: (typeof pending)[number]) => [`for ${a.requester_name}`, a.request_type_title ?? ""].filter(Boolean).join(" · ");
  return {
    open: pending
      .filter((a) => a.can_decide)
      .map((a) => ({
        key: `approval:${a.id}`,
        kind: "approval",
        title: a.subject,
        detail: detail(a),
        href: "/help/approvals",
        action: "Decide",
        due_at: null,
        days_left: null,
        overdue: false,
        again: "",
        note: "",
        note_by: "",
        set: null,
      })),
    done: decided
      .filter((a) => a.decided_at)
      .map((a) => ({
        key: `approval:${a.id}`,
        kind: "approval",
        title: a.subject,
        detail: detail(a),
        href: "/help/approvals",
        done_at: new Date(a.decided_at!).toISOString(),
        outcome: a.decision === "approved" ? "Approved" : "Declined",
        certificate: null,
      })),
  };
}

/** Which parts this person's list has. */
export async function todoKinds(user: SessionUser): Promise<TodoKind[]> {
  const [policy, train, help] = await Promise.all([
    featureEnabled("policy_ack"),
    featureEnabled("training").then(async (on) => on && (await userHolds(user, "training.read_own", { legacyMin: "viewer" }))),
    // A helpdesk that cannot answer leaves its part out rather than breaking the list.
    helpdeskCapabilities(user).then((c) => c.licensed && c.request, () => false),
  ]);
  return [...(policy ? (["policy"] as const) : []), ...(train ? (["training"] as const) : []), ...(help ? (["approval"] as const) : [])];
}

/** `done: false` when only what is open is needed (the next one to offer). */
export async function myTodos(user: SessionUser, opts: { done?: boolean; now?: Date } = {}): Promise<MyTodos> {
  const now = opts.now ?? new Date();
  const withDone = opts.done !== false;
  const [kinds, settings] = await Promise.all([todoKinds(user), getAppSettings()]);
  const tz = settings.timezone || "UTC";
  const [p, t, a, reviews] = await Promise.all([
    kinds.includes("policy") ? policies(user, tz, now, (iso) => formatDate(iso, settings)) : NONE,
    kinds.includes("training") ? training(user, tz, now) : NONE,
    kinds.includes("approval") ? approvals(user, withDone).catch(() => NONE) : NONE,
    withDone && (await userHolds(user, "change_request.read", { legacyMin: "approver" }))
      ? Promise.all([countOpenSuggestions(), countPendingChangeRequests()]).then(([x, y]) => x + y)
      : 0,
  ]);
  return {
    open: [...p.open, ...t.open, ...a.open].sort(byUrgency),
    done: withDone ? [...p.done, ...t.done, ...a.done].sort((x, y) => Date.parse(y.done_at) - Date.parse(x.done_at)) : [],
    kinds,
    reviews,
  };
}
