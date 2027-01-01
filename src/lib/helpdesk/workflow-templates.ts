// Ready-made workflows (1.42.0): New starter, Leaver, Access request,
// Purchase, Room or event setup. Each says which jobs it needs somebody for
// ("IT", "HR"); the person picks a team for each on one screen (guessed from
// the teams' names), and gets a draft with its stages, people and dates to
// change, and its request form when the desk has none that fits
// (lib/helpdesk/workflow-ready-made). A job nobody has is left out with its
// steps.
//
// Pure: the picker shows the same list the server builds from.

import type { HdFormField, HdWorkflowDefinitionB, HdWorkflowStepB } from "./types";

export const WORKFLOW_ROLES = {
  it: { label: "IT", hint: "Laptops, accounts and access", like: /\b(it|i\.t\.|information technology|tech|service ?desk|help ?desk|support|systems?)\b/i },
  hr: { label: "HR", hint: "Contracts, policies and welcome", like: /\b(hr|human resources|people|personnel|talent)\b/i },
  facilities: { label: "Facilities", hint: "Desks, rooms and badges", like: /\b(facilit\w*|office|building|premises|workplace|estates|maintenance|rooms?)\b/i },
  finance: { label: "Finance", hint: "Payroll, cards and invoices", like: /\b(financ\w*|account(s|ing)|payroll|purchas\w*|procurement|billing)\b/i },
  security: { label: "Security", hint: "Access reviews", like: /\b(secur\w*|infosec|compliance|risk)\b/i },
} as const;
export type WorkflowRole = keyof typeof WORKFLOW_ROLES;

export interface ReadyMade {
  key: string;
  title: string;
  /** One line on the picker. */
  says: string;
  /** A lucide icon name (components/helpdesk/desk/TeamIcon). */
  icon: string;
  roles: { role: WorkflowRole; /** Without a team for it there is no workflow. */ needed?: true }[];
  form: { description: string; eta: string; fields: HdFormField[] };
  /** Who answers the request itself: the first of these with a team. */
  owner: WorkflowRole[];
  build: (team: (r: WorkflowRole) => number) => HdWorkflowDefinitionB;
}

const yes = (key: string, label: string): HdFormField => ({ key, label, type: "checkbox" });
const onlyIf = (field: string) => ({ when: { match: "all" as const, rules: [{ source: "answer" as const, field, op: "is_true" as const }] } });
const before = (field: string, days: number) => ({ due: { field, offset_days: -days } });
const on = (field: string) => ({ due: { field } });
const after = (field: string, days: number) => ({ due: { field, offset_days: days } });
const finish = (title: string, stage: string, csat = true): HdWorkflowStepB => ({ key: "finish", kind: "finish", title, csat, stage });

export const READY_MADE: readonly ReadyMade[] = [
  {
    key: "new-starter",
    title: "New starter",
    says: "From the hire being approved to the 30-day check-in",
    icon: "user-plus",
    roles: [{ role: "hr", needed: true }, { role: "it", needed: true }, { role: "facilities" }, { role: "finance" }],
    owner: ["hr"],
    form: {
      description: "Everything a new colleague needs for day one.",
      eta: "Start at least 2 weeks ahead",
      fields: [
        { key: "starter_name", label: "New starter's name", type: "text", required: true },
        { key: "start_date", label: "Start date", type: "date", required: true },
        { key: "job_title", label: "Job title", type: "text", required: true },
        { key: "manager", label: "Manager", type: "user", required: true },
        yes("needs_laptop", "Needs a laptop"),
        yes("needs_card", "Needs a company card"),
      ],
    },
    build: (team) => ({
      trigger: {},
      stages: [
        { key: "before", title: "Before they start" },
        { key: "first_day", title: "The first day" },
        { key: "first_month", title: "The first month" },
      ],
      steps: [
        { key: "approve", kind: "approval", title: "HR approves the start", approver: { kind: "team", team_id: team("hr") }, on_decline: "close", remind_after_hours: 8, count: "business", stage: "before" },
        {
          key: "prepare",
          kind: "parallel",
          stage: "before",
          steps: [
            { key: "contract", kind: "task", title: "Contract and policies", team_id: team("hr"), where: "line", ...before("start_date", 7) },
            { key: "laptop", kind: "task", title: "Order the laptop", team_id: team("it"), where: "line", ...before("start_date", 7), ...onlyIf("needs_laptop") },
            { key: "accounts", kind: "task", title: "Create accounts and email", team_id: team("it"), where: "line", ...before("start_date", 5), description: "Email, sign-in, the shared folders and the apps their job needs." },
            { key: "badge", kind: "task", title: "Desk and building badge", team_id: team("facilities"), where: "line", ...before("start_date", 3) },
            { key: "payroll", kind: "task", title: "Add to payroll", team_id: team("finance"), where: "line", ...before("start_date", 3) },
          ],
        },
        { key: "build", kind: "task", title: "Set up the laptop", team_id: team("it"), where: "line", ...before("start_date", 2), ...onlyIf("needs_laptop"), stage: "before" },
        { key: "wait", kind: "wait", title: "Wait until the day before", until: { field: "start_date", offset_days: -1 }, stage: "before" },
        { key: "welcome", kind: "task", title: "First-day welcome", team_id: team("hr"), where: "line", ...on("start_date"), stage: "first_day" },
        { key: "induction", kind: "task", title: "IT induction", team_id: team("it"), where: "line", ...on("start_date"), stage: "first_day" },
        { key: "card", kind: "task", title: "Company card", team_id: team("finance"), where: "line", ...after("start_date", 1), ...onlyIf("needs_card"), stage: "first_day" },
        { key: "check_in", kind: "task", title: "30-day check-in", team_id: team("hr"), where: "line", ...after("start_date", 30), stage: "first_month" },
        { key: "tell", kind: "notify", title: "Tell the requester it is done", to: "requester", message: "{{starter_name}} is all set up, and the 30-day check-in is done.", stage: "first_month" },
        finish("Solve the request", "first_month"),
      ],
    }),
  },
  {
    key: "leaver",
    title: "Leaver",
    says: "Accounts closed on the last day, equipment back, final pay",
    icon: "user-minus",
    roles: [{ role: "hr", needed: true }, { role: "it", needed: true }, { role: "facilities" }, { role: "finance" }],
    owner: ["hr"],
    form: {
      description: "Somebody is leaving: their accounts, equipment and final pay.",
      eta: "Tell us as soon as you know the date",
      fields: [
        { key: "leaver_name", label: "Who is leaving?", type: "text", required: true },
        { key: "last_day", label: "Last day", type: "date", required: true },
        { key: "manager", label: "Manager", type: "user", required: true },
        yes("has_equipment", "Has equipment to give back"),
      ],
    },
    build: (team) => ({
      trigger: {},
      stages: [
        { key: "before", title: "Before they leave" },
        { key: "last_day", title: "The last day" },
        { key: "after", title: "Afterwards" },
      ],
      steps: [
        { key: "confirm", kind: "task", title: "Confirm the last day", team_id: team("hr"), where: "line", due: { after_hours: 8 }, count: "business", stage: "before" },
        {
          key: "prepare",
          kind: "parallel",
          stage: "before",
          steps: [
            { key: "handover", kind: "task", title: "Agree the handover with the manager", team_id: team("hr"), where: "line", ...before("last_day", 5) },
            { key: "returns", kind: "task", title: "Arrange the equipment's return", team_id: team("it"), where: "line", ...before("last_day", 3), ...onlyIf("has_equipment") },
          ],
        },
        { key: "wait", kind: "wait", title: "Wait until the last day", until: { field: "last_day" }, stage: "before" },
        {
          key: "close",
          kind: "parallel",
          stage: "last_day",
          steps: [
            { key: "accounts", kind: "task", title: "Close accounts and access", team_id: team("it"), where: "line", ...on("last_day") },
            { key: "badge", kind: "task", title: "Take back the badge and keys", team_id: team("facilities"), where: "line", ...on("last_day") },
            { key: "equipment", kind: "task", title: "Check in the equipment", team_id: team("it"), where: "line", ...on("last_day"), ...onlyIf("has_equipment") },
          ],
        },
        { key: "pay", kind: "task", title: "Final pay and expenses", team_id: team("finance"), where: "line", ...after("last_day", 7), stage: "after" },
        { key: "mailbox", kind: "task", title: "Close the mailbox", team_id: team("it"), where: "line", ...after("last_day", 30), stage: "after" },
        finish("Solve the request", "after", false),
      ],
    }),
  },
  {
    key: "access-request",
    title: "Access request",
    says: "The manager approves, IT gives access, Security reviews it",
    icon: "key",
    roles: [{ role: "it", needed: true }, { role: "security" }],
    owner: ["it"],
    form: {
      description: "Ask for access to an app, a folder or a system.",
      eta: "Usually within a day",
      fields: [
        { key: "what", label: "What do you need access to?", type: "text", required: true, help: "The app, folder or system, as you would find it." },
        { key: "reason", label: "Why do you need it?", type: "textarea", required: true },
        { key: "needed_by", label: "When do you need it by?", type: "date" },
        yes("sensitive", "It holds personal or payment details"),
      ],
    },
    build: (team) => ({
      trigger: {},
      stages: [
        { key: "approve", title: "Approval" },
        { key: "access", title: "Access" },
      ],
      steps: [
        { key: "manager", kind: "approval", title: "Your manager approves", approver: { kind: "manager" }, on_decline: "close", remind_after_hours: 8, count: "business", stage: "approve" },
        { key: "review", kind: "approval", title: "Security approves", approver: { kind: "team", team_id: team("security") }, on_decline: "close", remind_after_hours: 8, count: "business", ...onlyIf("sensitive"), stage: "approve" },
        { key: "grant", kind: "task", title: "Give access", team_id: team("it"), where: "line", due: { after_hours: 8 }, count: "business", stage: "access" },
        { key: "tell", kind: "notify", title: "Tell the requester", to: "requester", message: "You now have access to {{what}}.", stage: "access" },
        finish("Solve the request", "access", false),
      ],
    }),
  },
  {
    key: "purchase",
    title: "Purchase",
    says: "Approved by the manager and Finance, ordered, delivered, paid",
    icon: "cart",
    roles: [{ role: "finance", needed: true }, { role: "facilities" }],
    owner: ["finance"],
    form: {
      description: "Ask for something to be bought.",
      eta: "Approval usually takes 2 days",
      fields: [
        { key: "item", label: "What do you need?", type: "text", required: true },
        { key: "cost", label: "About how much does it cost?", type: "number", required: true },
        { key: "reason", label: "Why do you need it?", type: "textarea", required: true },
        { key: "needed_by", label: "When do you need it by?", type: "date" },
      ],
    },
    build: (team) => ({
      trigger: {},
      stages: [
        { key: "approve", title: "Approval" },
        { key: "order", title: "Order and delivery" },
        { key: "pay", title: "Payment" },
      ],
      steps: [
        { key: "manager", kind: "approval", title: "Your manager approves", approver: { kind: "manager" }, on_decline: "close", remind_after_hours: 8, count: "business", stage: "approve" },
        { key: "budget", kind: "approval", title: "Finance approves the cost", approver: { kind: "team", team_id: team("finance") }, on_decline: "close", remind_after_hours: 8, count: "business", stage: "approve" },
        { key: "order", kind: "task", title: "Place the order", team_id: team("finance"), where: "ticket", due: { after_hours: 16 }, count: "business", stage: "order", outputs: [{ key: "arrives", label: "Expected delivery", type: "date" }] },
        { key: "tell", kind: "notify", title: "Tell the requester it is ordered", to: "requester", message: "Your {{item}} is ordered. Expected delivery: {{outputs.order.arrives}}.", stage: "order" },
        { key: "deliver", kind: "task", title: "Receive and hand over", team_id: team("facilities"), where: "line", due: { after_hours: 24 * 14 }, stage: "order" },
        { key: "invoice", kind: "task", title: "Pay the invoice", team_id: team("finance"), where: "line", due: { after_hours: 24 * 30 }, stage: "pay" },
        finish("Solve the request", "pay"),
      ],
    }),
  },
  {
    key: "room-or-event",
    title: "Room or event setup",
    says: "Booked, set up, run on the day and cleared away",
    icon: "calendar",
    roles: [{ role: "facilities", needed: true }, { role: "it" }],
    owner: ["facilities"],
    form: {
      description: "A meeting, a visit or an event that needs a room set up.",
      eta: "Ask at least a week ahead",
      fields: [
        { key: "event", label: "What is it?", type: "text", required: true },
        { key: "event_date", label: "Date", type: "date", required: true },
        { key: "people", label: "How many people?", type: "number", required: true },
        { key: "room", label: "Which room, if you know?", type: "text" },
        yes("needs_av", "Needs a screen, sound or a video call"),
        yes("needs_food", "Needs food or drinks"),
      ],
    },
    build: (team) => ({
      trigger: {},
      stages: [
        { key: "before", title: "Before the day" },
        { key: "day", title: "On the day" },
      ],
      steps: [
        { key: "book", kind: "task", title: "Book the room", team_id: team("facilities"), where: "ticket", due: { after_hours: 8 }, count: "business", stage: "before", outputs: [{ key: "room", label: "Room", type: "text", required: true }] },
        { key: "tell", kind: "notify", title: "Tell the requester the room", to: "requester", message: "{{event}} is booked in {{outputs.book.room}}.", stage: "before" },
        {
          key: "prepare",
          kind: "parallel",
          stage: "before",
          steps: [
            { key: "food", kind: "task", title: "Order food and drinks", team_id: team("facilities"), where: "line", ...before("event_date", 3), ...onlyIf("needs_food") },
            { key: "av", kind: "task", title: "Check the screen, sound and call", team_id: team("it"), where: "line", ...before("event_date", 1), ...onlyIf("needs_av") },
          ],
        },
        { key: "wait", kind: "wait", title: "Wait until the day", until: { field: "event_date" }, stage: "before" },
        { key: "setup", kind: "task", title: "Set up the room", team_id: team("facilities"), where: "line", ...on("event_date"), stage: "day" },
        { key: "clear", kind: "task", title: "Clear away", team_id: team("facilities"), where: "line", ...after("event_date", 1), stage: "day" },
        finish("Solve the request", "day"),
      ],
    }),
  },
];

export const readyMade = (key: unknown): ReadyMade | undefined => READY_MADE.find((t) => t.key === key);

/** The team a job most likely is: its own name first, then a name that says so. */
export function guessTeam(role: WorkflowRole, teams: readonly { id: number; name: string }[]): number | null {
  const r = WORKFLOW_ROLES[role];
  const named = teams.find((t) => t.name.trim().toLowerCase() === r.label.toLowerCase());
  return (named ?? teams.find((t) => r.like.test(t.name)))?.id ?? null;
}

const NONE = 0;

/** The steps, with the picked teams; those of a job with no team left out, and what reads them with them. */
export function buildReadyMade(t: ReadyMade, teams: Partial<Record<WorkflowRole, number>>): HdWorkflowDefinitionB {
  const def = t.build((r) => teams[r] ?? NONE);
  const keep = (s: HdWorkflowStepB) => (s.kind === "task" ? s.team_id !== NONE : s.kind === "approval" && s.approver.kind === "team" ? s.approver.team_id !== NONE : true);
  const steps: HdWorkflowStepB[] = [];
  for (const s of def.steps) {
    if (s.kind !== "parallel") {
      if (keep(s)) steps.push(s);
      continue;
    }
    const tasks = s.steps.filter(keep);
    if (tasks.length > 1) steps.push({ ...s, steps: tasks });
    else if (tasks.length) steps.push({ ...tasks[0], ...(s.stage ? { stage: s.stage } : {}) });
  }
  return { ...def, stages: def.stages?.filter((g) => steps.some((s) => s.stage === g.key)), steps };
}

/** The form's questions the steps read: a desk's own form fits when it asks all of them. */
export function fieldsUsed(t: ReadyMade, def: HdWorkflowDefinitionB): HdFormField[] {
  const text = JSON.stringify(def.steps);
  return t.form.fields.filter((f) => text.includes(`"field":"${f.key}"`) || text.includes(`{{${f.key}}}`));
}

/** How many steps people would see (a group's each count). */
export const stepCount = (def: Pick<HdWorkflowDefinitionB, "steps">) => def.steps.reduce((n, s) => n + (s.kind === "parallel" ? s.steps.length : 1), 0);

interface FormOwner {
  id: number;
  title: string;
  form: HdFormField[] | null;
  workflow_id?: number | null;
  active?: number | boolean;
}

/**
 * The desk's own request form this can start from: one that asks everything
 * the steps read and starts no workflow yet. The one of the same name first.
 */
export function formThatFits<T extends FormOwner>(t: ReadyMade, def: HdWorkflowDefinitionB, types: readonly T[]): T | null {
  const used = fieldsUsed(t, def);
  const asks = (x: T) => used.every((f) => x.form?.some((g) => g.key === f.key && g.type === f.type));
  const named = (x: T) => x.title.trim().toLowerCase() === t.title.toLowerCase();
  const fit = types.filter((x) => !x.workflow_id && asks(x) && (used.length > 0 || named(x)));
  return fit.find(named) ?? fit[0] ?? null;
}

/** What a new form is called: the workflow's name, or with "(new)" when a request type has it already. */
export function newFormTitle(title: string, types: readonly { title: string }[]): string {
  const has = (v: string) => types.some((x) => x.title.trim().toLowerCase() === v.toLowerCase());
  if (!has(title)) return title;
  let v = `${title} (new)`;
  for (let n = 2; has(v); n++) v = `${title} (new ${n})`;
  return v;
}
