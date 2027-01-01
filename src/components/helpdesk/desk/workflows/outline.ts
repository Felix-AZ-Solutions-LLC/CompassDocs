// The outline's model (1.42.0): a workflow as one list of lines, each a step
// with the stage it is in and, when it starts together with its neighbors,
// the group they share. The stored definition nests a group's tasks in a
// "parallel" step; here they are lines like any other, which is what makes
// adding, moving, duplicating and editing several at once the same few
// operations. `read` takes a definition apart, `write` puts it back.
//
// `write` keeps the rules the server checks (lib/helpdesk/workflows):
//   - the steps follow the stages' order, and every step is in a stage;
//   - Finish is last;
//   - a group holds neighboring tasks of one stage.
// So no operation here can produce an order the server refuses. What an
// operation can leave behind is a step that reads one which now comes later;
// `problems` says that on the line, in words.
//
// Every operation takes a definition and answers the next one, or a sentence
// saying why not. No React here.

import type {
  HdCountDef,
  HdDueDef,
  HdFormField,
  HdStageDef,
  HdStepCondition,
  HdTaskAssign,
  HdTaskStepDefB,
  HdWorkflowDefinition,
  HdWorkflowStepB,
} from "@/lib/helpdesk/types";
import { conditionFields, earlierTasks, findField, routeFields, ruleProblem } from "../workflow-multi/conditions";
import { dateFields } from "./model";

/** A step that is a line: every kind but a group. */
export type LineStep = Exclude<HdWorkflowStepB, { kind: "parallel" }>;
export type LineKind = LineStep["kind"];

export interface Line {
  step: LineStep;
  /** Its stage's key; "" when the workflow has none. */
  stage: string;
  /** The neighbors it starts with; "" = on its own. */
  group: string;
}

interface GroupInfo {
  title?: string;
  when?: HdStepCondition;
}

export interface Outline {
  trigger: HdWorkflowDefinition["trigger"];
  stages: HdStageDef[];
  lines: Line[];
  groups: Record<string, GroupInfo>;
}

export type Done = { ok: true; def: HdWorkflowDefinition; /** The lines it made or moved. */ keys: string[] } | { ok: false; why: string };

/** lib/helpdesk/workflows WORKFLOW_LIMITS. */
export const OUTLINE_MAX = { steps: 30, group: 10, stages: 12, title: 200 } as const;

const done = (def: HdWorkflowDefinition, keys: string[] = []): Done => ({ ok: true, def, keys });
const no = (why: string): Done => ({ ok: false, why });

// --- Apart and together -------------------------------------------------------------

export function read(def: HdWorkflowDefinition): Outline {
  const lines: Line[] = [];
  const groups: Outline["groups"] = {};
  for (const raw of def.steps as HdWorkflowStepB[]) {
    const { stage = "", ...s } = raw as HdWorkflowStepB & { stage?: string };
    if (s.kind === "parallel") {
      groups[s.key] = { ...(s.title ? { title: s.title } : {}), ...(s.when ? { when: s.when } : {}) };
      for (const t of s.steps) lines.push({ step: t, stage, group: s.key });
    } else lines.push({ step: s as LineStep, stage, group: "" });
  }
  return { trigger: def.trigger, stages: def.stages ?? [], lines, groups };
}

function keysOf(o: Pick<Outline, "lines" | "groups" | "stages">): Set<string> {
  return new Set([...o.lines.map((l) => l.step.key), ...Object.keys(o.groups), ...o.stages.map((s) => s.key)]);
}

function fresh(used: Set<string>, prefix: string): string {
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  used.add(`${prefix}${n}`);
  return `${prefix}${n}`;
}

export function write(o: Outline): HdWorkflowDefinition {
  const at = (stage: string) => o.stages.findIndex((s) => s.key === stage);
  // Every line in a stage: one that names none goes with the line above it.
  let last = o.stages[0]?.key ?? "";
  let lines = o.lines.map((l) => {
    const stage = !o.stages.length ? "" : at(l.stage) >= 0 ? l.stage : last;
    last = stage;
    return { ...l, stage };
  });
  if (o.stages.length) lines = lines.map((l, i) => ({ l, i })).sort((a, b) => at(a.l.stage) - at(b.l.stage) || a.i - b.i).map((x) => x.l);
  // Finish goes last, in the last stage.
  const finish = lines.filter((l) => l.step.kind === "finish");
  if (finish.length) lines = [...lines.filter((l) => l.step.kind !== "finish"), ...finish.map((f) => ({ ...f, stage: o.stages[o.stages.length - 1]?.key ?? "", group: "" }))];
  const used = keysOf(o);
  const seen = new Set<string>();
  const steps: HdWorkflowStepB[] = [];
  const put = (s: HdWorkflowStepB, stage: string) => steps.push(stage ? { ...s, stage } : s);
  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    let j = i + 1;
    if (l.group && l.step.kind === "task") while (j < lines.length && lines[j].group === l.group && lines[j].stage === l.stage && lines[j].step.kind === "task") j++;
    const run = lines.slice(i, j);
    const info = (l.group && o.groups[l.group]) || {};
    i = j;
    if (run.length === 1) {
      const t = l.step;
      // One task left is just a task; what the group was for goes with it.
      if (!info.when) put(t, l.stage);
      else if (!t.when) put({ ...t, when: info.when }, l.stage);
      else put({ key: seen.has(l.group) ? fresh(used, "g") : l.group, kind: "parallel", when: info.when, steps: [t as HdTaskStepDefB] }, l.stage);
      seen.add(l.group);
      continue;
    }
    // A group split by a move: the first part keeps its key, the rest get their own.
    const key = seen.has(l.group) ? fresh(used, "g") : l.group;
    seen.add(l.group);
    put({ key, kind: "parallel", ...info, steps: run.map((r) => r.step as HdTaskStepDefB) }, l.stage);
  }
  return { trigger: o.trigger, ...(o.stages.length ? { stages: o.stages } : {}), steps: steps as HdWorkflowDefinition["steps"] };
}

// --- Reading ------------------------------------------------------------------------

/** How many of the server's steps a definition has: a group counts once. */
const overSteps = (def: HdWorkflowDefinition) => def.steps.length > OUTLINE_MAX.steps;
const overGroup = (def: HdWorkflowDefinition) => def.steps.some((s) => s.kind === "parallel" && s.steps.length > OUTLINE_MAX.group);
const TOO_MANY = `A workflow has up to ${OUTLINE_MAX.steps} steps. Start a second workflow for the rest.`;
const GROUP_FULL = `Up to ${OUTLINE_MAX.group} steps can start at the same time.`;

function settle(o: Outline, keys: string[]): Done {
  const def = write(o);
  if (overGroup(def)) return no(GROUP_FULL);
  if (overSteps(def)) return no(TOO_MANY);
  return done(def, keys);
}

export const lineKey = (l: Line) => l.step.key;
const indexOf = (o: Outline, key: string) => o.lines.findIndex((l) => l.step.key === key);

/** The steps a line starts together with, itself left out. */
export function startsWith(o: Outline, key: string): Line[] {
  const l = o.lines[indexOf(o, key)];
  return l?.group ? o.lines.filter((x) => x.group === l.group && x !== l) : [];
}

/** Does it start together with the line above it? */
export function withAbove(o: Outline, key: string): boolean {
  const i = indexOf(o, key);
  return i > 0 && !!o.lines[i].group && o.lines[i - 1].group === o.lines[i].group;
}

/** A line nobody has filled in: Enter's last one, dropped when the workflow is saved. A step that is already saved (`saved`, the keys) never is: with its name cleared it asks for one. */
export function isBlank(s: LineStep, saved?: ReadonlySet<string>): boolean {
  if (s.kind !== "task" || s.title.trim() || saved?.has(s.key)) return false;
  return !s.due && !s.when && !s.assign && !s.route && !s.outputs?.length && !s.checklist_ids?.length && !s.description?.trim();
}

export function withoutBlanks(def: HdWorkflowDefinition, saved?: ReadonlySet<string>): HdWorkflowDefinition {
  const o = read(def);
  return o.lines.some((l) => isBlank(l.step, saved)) ? write({ ...o, lines: o.lines.filter((l) => !isBlank(l.step, saved)) }) : def;
}

// --- Adding -------------------------------------------------------------------------

/** Where a new line goes: under a line, above one, or at the end of a stage ("" = of the list). */
export type Spot = { after: string } | { before: string } | { stage: string };

export interface NewLine {
  kind?: LineKind;
  title?: string;
  team_id?: number | null;
}

function newLineStep(used: Set<string>, n: NewLine, teamId: number | null): LineStep {
  const title = n.title ?? "";
  switch (n.kind ?? "task") {
    case "approval":
      return { key: fresh(used, "a"), kind: "approval", title: title || "Manager approves", approver: { kind: "manager" }, on_decline: "close", remind_after_hours: 8 };
    case "wait":
      return { key: fresh(used, "w"), kind: "wait", title: title || "Wait a day", until: { after_hours: 24 } };
    case "notify":
      return { key: fresh(used, "n"), kind: "notify", title: title || "Tell the requester", to: "requester", message: "Hi {{requester.first_name}}, your request #{{ticket.number}} has moved on." };
    case "finish":
      return { key: fresh(used, "f"), kind: "finish", title: title || "Solve the request", csat: true };
    default:
      // A new step is a line in the request (HdTaskStepDefB.where); its settings turn it into a ticket.
      return { key: fresh(used, "t"), kind: "task", title, team_id: n.team_id ?? teamId ?? 0, where: "line" };
  }
}

/** The team of the last task above `i` (1.40.0): a new one takes it. Never just the first team there is. */
function teamAbove(o: Outline, i: number): number | null {
  for (let j = Math.min(i, o.lines.length) - 1; j >= 0; j--) {
    const s = o.lines[j].step;
    if (s.kind === "task" && s.team_id) return s.team_id;
  }
  return null;
}

/** The place in `lines`, and what a line put there belongs to. */
function place(o: Outline, spot: Spot, task: boolean): { i: number; stage: string; group: string } {
  let i: number;
  let stage: string;
  let group = "";
  if ("stage" in spot) {
    stage = spot.stage || o.stages[o.stages.length - 1]?.key || "";
    i = o.lines.length;
    while (i > 0 && o.stages.length && o.stages.findIndex((s) => s.key === o.lines[i - 1].stage) > o.stages.findIndex((s) => s.key === stage)) i--;
  } else {
    const key = "after" in spot ? spot.after : spot.before;
    const at = Math.max(0, indexOf(o, key));
    i = "after" in spot ? at + 1 : at;
    stage = o.lines[at]?.stage ?? "";
    group = o.lines[at]?.group ?? "";
    // Only a task starts with others: anything else goes past them.
    if (group && !task) {
      while (o.lines[i]?.group === group && (o.lines[i - 1]?.group === group || "after" in spot)) i++;
      group = "";
    }
  }
  // Nothing goes under Finish.
  const f = o.lines.findIndex((l) => l.step.kind === "finish");
  if (f >= 0 && i > f) {
    i = f;
    group = "";
  }
  return { i, stage, group };
}

export function addLines(def: HdWorkflowDefinition, spot: Spot, news: NewLine[]): Done {
  const o = read(def);
  if (news.some((n) => n.kind === "finish") && o.lines.some((l) => l.step.kind === "finish")) return no("This workflow already has its Finish. It is the last step.");
  const used = keysOf(o);
  const p = place(o, spot, news.every((n) => (n.kind ?? "task") === "task"));
  const team = teamAbove(o, p.i);
  const made = news.map((n): Line => ({ step: newLineStep(used, n, team), stage: p.stage, group: p.group }));
  const lines = o.lines.slice();
  lines.splice(p.i, 0, ...made);
  return settle({ ...o, lines }, made.map(lineKey));
}

// --- Changing -----------------------------------------------------------------------

/** Change some lines' steps; the rest stay the same objects. */
export function changeLines(def: HdWorkflowDefinition, keys: Iterable<string>, fn: (s: LineStep) => LineStep): HdWorkflowDefinition {
  const which = new Set(keys);
  const o = read(def);
  return write({ ...o, lines: o.lines.map((l) => (which.has(l.step.key) ? { ...l, step: fn(l.step) } : l)) });
}

/** What the group of a line is called, and when it runs. */
export function changeGroup(def: HdWorkflowDefinition, key: string, patch: Partial<GroupInfo>): HdWorkflowDefinition {
  const o = read(def);
  const g = o.lines[indexOf(o, key)]?.group;
  if (!g) return def;
  const next = { ...o.groups[g], ...patch };
  if (!next.title?.trim()) delete next.title;
  if (!next.when?.rules.length) delete next.when;
  return write({ ...o, groups: { ...o.groups, [g]: next } });
}

/** A step of another kind: its name, place and condition stay. */
export function convertLine(def: HdWorkflowDefinition, key: string, kind: LineKind): Done {
  const o = read(def);
  const i = indexOf(o, key);
  const l = o.lines[i];
  if (!l || l.step.kind === kind) return done(def, [key]);
  if (kind === "finish" && o.lines.some((x) => x.step.kind === "finish")) return no("This workflow already has its Finish. It is the last step.");
  const made = newLineStep(new Set(), { kind, title: l.step.title, team_id: l.step.kind === "task" ? l.step.team_id : teamAbove(o, i) }, null);
  const step = { ...made, key, ...(l.step.when ? { when: l.step.when } : {}) } as LineStep;
  // An approval asks the team or the person who would have done it.
  if (step.kind === "approval" && l.step.kind === "task") {
    if (l.step.assign?.kind === "user" && l.step.assign.user_id) step.approver = { kind: "user", user_id: l.step.assign.user_id };
    else if (l.step.team_id) step.approver = { kind: "team", team_id: l.step.team_id };
  }
  const lines = o.lines.slice();
  lines[i] = { ...l, step, group: kind === "task" ? l.group : "" };
  // Out of the middle of a group, it goes under it.
  if (kind !== "task" && l.group && o.lines[i - 1]?.group === l.group && o.lines[i + 1]?.group === l.group) {
    lines.splice(i, 1);
    let end = i;
    while (lines[end]?.group === l.group) end++;
    lines.splice(end, 0, { ...l, step, group: "" });
  }
  return settle({ ...o, lines }, [key]);
}

// --- At the same time ---------------------------------------------------------------

/** A line leaving its group keeps the group's Only if, unless it has its own. */
function leave(o: Outline, l: Line): Line {
  const when = l.group ? o.groups[l.group]?.when : undefined;
  return { ...l, group: "", step: when && !l.step.when ? ({ ...l.step, when } as LineStep) : l.step };
}

/** Start a line together with the one above it. */
export function joinAbove(def: HdWorkflowDefinition, key: string): Done {
  const o = read(def);
  const i = indexOf(o, key);
  const [above, l] = [o.lines[i - 1], o.lines[i]];
  if (!l) return done(def);
  if (!above || above.stage !== l.stage) return no("There is no step above it in this stage.");
  if (l.step.kind !== "task" || above.step.kind !== "task") return no("Only steps somebody does can start at the same time.");
  if (above.group && above.group === l.group) return done(def, [key]);
  const g = above.group || l.group || fresh(keysOf(o), "g");
  const lines = o.lines.slice();
  lines[i - 1] = { ...above, group: g };
  // Its own group comes with it.
  for (let j = i; j < lines.length && (j === i || (l.group && lines[j].group === l.group)); j++) lines[j] = { ...lines[j], group: g };
  return settle({ ...o, lines, groups: { ...o.groups, [g]: o.groups[g] ?? {} } }, [key]);
}

/** Start a line after the one above it: what stood below it in the group stays with it. */
export function splitAbove(def: HdWorkflowDefinition, key: string): Done {
  const o = read(def);
  const i = indexOf(o, key);
  const l = o.lines[i];
  if (!l?.group || o.lines[i - 1]?.group !== l.group) return done(def, [key]);
  const g = fresh(keysOf(o), "g");
  const when = o.groups[l.group]?.when;
  const lines = o.lines.map((x, j) => (j >= i && x.group === l.group ? { ...x, group: g } : x));
  return settle({ ...o, lines, groups: { ...o.groups, [g]: when ? { when } : {} } }, [key]);
}

/** Take a line out of its group altogether, where it stands; the rest of the group closes up above it. */
export function leaveGroup(def: HdWorkflowDefinition, key: string): Done {
  const o = read(def);
  const i = indexOf(o, key);
  const l = o.lines[i];
  if (!l?.group) return done(def, [key]);
  const lines = o.lines.slice();
  lines.splice(i, 1);
  let end = i;
  while (lines[end]?.group === l.group) end++;
  lines.splice(end, 0, leave(o, l));
  return settle({ ...o, lines }, [key]);
}

/** Start several lines at the same time: they gather under the first of them. */
export function sameTime(def: HdWorkflowDefinition, keys: string[]): Done {
  const o = read(def);
  const which = o.lines.filter((l) => keys.includes(l.step.key));
  if (which.length < 2) return no("Select two or more steps to start them at the same time.");
  if (which.some((l) => l.step.kind !== "task")) return no("Only steps somebody does can start at the same time. Leave out approvals, waits and notices.");
  if (new Set(which.map((l) => l.stage)).size > 1) return no("Steps that start at the same time are in one stage. Move them together first.");
  const first = which[0];
  const g = which.every((l) => l.group === first.group) && first.group ? first.group : fresh(keysOf(o), "g");
  const made = which.map((l) => ({ ...leave(o, l), group: g }));
  // Under everything the first one started with, when that stays behind.
  const rest = o.lines.filter((l) => !which.includes(l));
  let at = o.lines.slice(0, o.lines.indexOf(first)).filter((l) => !which.includes(l)).length;
  while (first.group && rest[at]?.group === first.group && rest[at - 1]?.group === first.group) at++;
  rest.splice(at, 0, ...made);
  return settle({ ...o, lines: rest, groups: { ...o.groups, [g]: o.groups[g] ?? {} } }, made.map(lineKey));
}

// --- Moving -------------------------------------------------------------------------

/** Where moved lines go: above a line, or at the end of a stage ("" = of the list). */
export type Target = { before: string } | { end: string };

/**
 * Put lines somewhere else, in the order they stand. A line dropped between
 * two that start together starts with them (an approval, a wait or a notice
 * goes under them instead); one that leaves its group leaves it for good.
 */
export function moveLines(def: HdWorkflowDefinition, keys: string[], to: Target): Done {
  const o = read(def);
  const which = new Set(keys.filter((k) => o.lines.some((l) => l.step.key === k && l.step.kind !== "finish")));
  if (!which.size) return keys.length ? no("Finish stays last: it solves the request.") : done(def);
  if ("before" in to && which.has(to.before)) {
    // Dropped on itself: above the next line that isn't moving.
    const i = indexOf(o, to.before);
    const next = o.lines.slice(i).find((l) => !which.has(l.step.key));
    to = next && next.stage === o.lines[i].stage ? { before: next.step.key } : { end: o.lines[i].stage };
  }
  const moving = o.lines.filter((l) => which.has(l.step.key));
  const rest: Outline = { ...o, lines: o.lines.filter((l) => !which.has(l.step.key)) };
  const p = "before" in to ? { i: indexOf(rest, to.before), stage: rest.lines[indexOf(rest, to.before)]?.stage ?? "" } : place(rest, { stage: to.end }, false);
  let i = p.i;
  const [above, below] = [rest.lines[i - 1], rest.lines[i]];
  const between = above?.group && above.group === below?.group ? above.group : "";
  const join = between && moving.every((l) => l.step.kind === "task") ? between : "";
  if (between && !join) while (rest.lines[i]?.group === between) i++;
  // Still beside its own group, it stays in it.
  const beside = new Set([rest.lines[i - 1]?.group, rest.lines[i]?.group].filter(Boolean));
  const own = new Map<string, number>();
  for (const l of moving) if (l.group) own.set(l.group, (own.get(l.group) ?? 0) + 1);
  const placed = moving.map((l) => {
    const stay = !join && l.group && (own.get(l.group)! > 1 || beside.has(l.group)) && l.stage === p.stage;
    const together = !join && l.group && own.get(l.group)! > 1;
    const left = join || stay || together ? l : leave(o, l);
    return { ...left, stage: p.stage, group: join || (stay || together ? l.group : "") };
  });
  const lines = rest.lines.slice();
  lines.splice(i, 0, ...placed);
  return settle({ ...o, lines }, placed.map(lineKey));
}

/** One place up (-1) or down (+1), across a stage's edge too. */
export function nudge(def: HdWorkflowDefinition, key: string, dir: -1 | 1): Done {
  const o = read(def);
  const i = indexOf(o, key);
  const l = o.lines[i];
  if (!l) return done(def);
  if (l.step.kind === "finish") return no("Finish stays last: it solves the request.");
  const s = o.stages.findIndex((x) => x.key === l.stage);
  const other = o.lines[i + dir];
  if (!other || other.stage !== l.stage || other.step.kind === "finish") {
    const stage = o.stages[s + dir];
    if (!stage) return done(def, [key]);
    const first = o.lines.find((x) => x.stage === stage.key);
    return moveLines(def, [key], dir < 0 || !first ? { end: stage.key } : { before: first.step.key });
  }
  // At the edge of its own group: out of it, where it stands.
  if (l.group && other.group !== l.group) {
    const lines = o.lines.slice();
    lines[i] = leave(o, l);
    return settle({ ...o, lines }, [key]);
  }
  // Past a neighbor of another group: first into it, then through it.
  if (other.group && !l.group && l.step.kind === "task") {
    const g = other.group;
    if (o.lines.filter((x) => x.group === g).length >= OUTLINE_MAX.group) return no(GROUP_FULL);
    const lines = o.lines.slice();
    lines[i] = { ...leave(o, l), group: g };
    return settle({ ...o, lines }, [key]);
  }
  const jump = other.group && !l.group ? o.lines.filter((x) => x.group === other.group).length : 1;
  const lines = o.lines.slice();
  lines.splice(i, 1);
  lines.splice(i + dir * jump, 0, l);
  return settle({ ...o, lines }, [key]);
}

export function canNudge(def: HdWorkflowDefinition, key: string, dir: -1 | 1): boolean {
  const r = nudge(def, key, dir);
  return r.ok && JSON.stringify(r.def) !== JSON.stringify(def);
}

/** Lines to the end of a stage; the ones already there stay where they are. */
export function toStage(def: HdWorkflowDefinition, keys: string[], stage: string): Done {
  const o = read(def);
  const go = keys.filter((k) => o.lines[indexOf(o, k)]?.stage !== stage);
  return go.length ? moveLines(def, go, { end: stage }) : done(def, keys);
}

// --- Removing and copying -----------------------------------------------------------

export function removeLines(def: HdWorkflowDefinition, keys: string[]): HdWorkflowDefinition {
  const o = read(def);
  return write({ ...o, lines: o.lines.filter((l) => !keys.includes(l.step.key)) });
}

/** Copies read each other where the originals did: an earlier step's person, hand-off fields, a message's placeholders. */
function copies(lines: Line[], used: Set<string>): { made: Line[]; group: Map<string, string> } {
  const keys = new Map<string, string>();
  const group = new Map<string, string>();
  for (const l of lines) {
    keys.set(l.step.key, fresh(used, l.step.key.replace(/\d+$/, "").slice(0, 36) || "t"));
    if (l.group && !group.has(l.group)) group.set(l.group, fresh(used, "g"));
  }
  const text = (v: string) => v.replace(/\{\{\s*outputs\.([a-z0-9_-]+)\./g, (m, k: string) => (keys.has(k) ? m.replace(`outputs.${k}.`, `outputs.${keys.get(k)}.`) : m));
  const made = lines.map((l): Line => {
    const s = structuredClone(l.step) as LineStep & { assign?: HdTaskAssign; message?: string; description?: string };
    s.key = keys.get(l.step.key)!;
    if (s.assign?.kind === "step" && keys.has(s.assign.step_key)) s.assign = { kind: "step", step_key: keys.get(s.assign.step_key)! };
    if (s.when)
      s.when.rules = s.when.rules.map((r) => {
        const [k, ...rest] = r.field.split(".");
        return r.source === "output" && keys.has(k) ? { ...r, field: [keys.get(k), ...rest].join(".") } : r;
      });
    if (typeof s.message === "string") s.message = text(s.message);
    if (typeof s.description === "string") s.description = text(s.description);
    return { step: s, stage: l.stage, group: l.group ? group.get(l.group)! : "" };
  });
  return { made, group };
}

/** Copies under the last of them; one step of a group copies into its group. */
export function duplicateLines(def: HdWorkflowDefinition, keys: string[]): Done {
  const o = read(def);
  const which = o.lines.filter((l) => keys.includes(l.step.key) && l.step.kind !== "finish");
  if (!which.length) return no("A workflow has one Finish.");
  const last = which[which.length - 1];
  const { made, group } = copies(which, keysOf(o));
  let at = o.lines.indexOf(last) + 1;
  if (which.length === 1 && last.group) made[0].group = last.group;
  else while (last.group && o.lines[at]?.group === last.group) at++;
  const groups = { ...o.groups };
  for (const [from, to] of group) groups[to] = { ...o.groups[from] };
  const lines = o.lines.slice();
  lines.splice(at, 0, ...made.map((l) => ({ ...l, stage: last.stage })));
  return settle({ ...o, lines, groups }, made.map(lineKey));
}

/**
 * Put removed lines back (the notice's Undo): all as before when nothing
 * changed since, else each under the line it stood under, as it was.
 */
export function restoreLines(now: HdWorkflowDefinition, before: HdWorkflowDefinition, after: HdWorkflowDefinition, keys: string[]): HdWorkflowDefinition {
  if (now === after) return before;
  const was = read(before);
  let o = read(now);
  for (const [i, l] of was.lines.entries()) {
    if (!keys.includes(l.step.key) || indexOf(o, l.step.key) >= 0) continue;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = indexOf(o, was.lines[j].step.key);
      if (k >= 0) {
        at = k + 1;
        break;
      }
    }
    const beside = o.lines[at - 1] ?? o.lines[at];
    const stage = o.stages.some((s) => s.key === l.stage) ? l.stage : (beside?.stage ?? "");
    const whole = l.group && o.lines.some((x) => x.group === l.group && x.stage === stage);
    const lines = o.lines.slice();
    lines.splice(at, 0, { ...l, stage, group: whole || keys.length > 1 ? l.group : "" });
    o = { ...o, lines, groups: { ...was.groups, ...o.groups } };
  }
  return write(o);
}

// --- Stages -------------------------------------------------------------------------

/** A stage at `index`. A workflow without any first gets one for the steps it has. */
export function addStage(def: HdWorkflowDefinition, index: number, title = "New stage"): Done & { stage?: string } {
  const o = read(def);
  const used = keysOf(o);
  const stages = o.stages.slice();
  let lines = o.lines;
  if (!stages.length && lines.some((l) => l.step.kind !== "finish")) {
    const s = { key: fresh(used, "stage"), title: "Stage 1" };
    stages.push(s);
    lines = lines.map((l) => ({ ...l, stage: s.key }));
    index = index > 0 ? 1 : 0;
  }
  if (stages.length >= OUTLINE_MAX.stages) return no(`A workflow has up to ${OUTLINE_MAX.stages} stages.`);
  const stage = { key: fresh(used, "stage"), title };
  stages.splice(Math.min(index, stages.length), 0, stage);
  return { ...settle({ ...o, stages, lines }, []), stage: stage.key };
}

/** A new stage that starts at this line: it and what stands under it in its stage move in. */
export function stageFrom(def: HdWorkflowDefinition, key: string, title = "New stage"): Done & { stage?: string } {
  const o = read(def);
  const i = indexOf(o, key);
  const l = o.lines[i];
  if (!l || l.step.kind === "finish") return done(def);
  const at = o.stages.findIndex((s) => s.key === l.stage);
  if (at < 0 && i === 0) {
    // From the first step of a plain list: one stage for all of it.
    const stage = { key: fresh(keysOf(o), "stage"), title };
    return { ...settle({ ...o, stages: [stage] }, []), stage: stage.key };
  }
  const made = addStage(def, Math.max(at, 0) + 1, title);
  if (!made.ok || !made.stage) return made;
  const now = read(made.def);
  const old = now.lines[i].stage;
  const lines = now.lines.map((x, j) => (j >= i && x.stage === old ? { ...x, stage: made.stage! } : x));
  return { ...settle({ ...now, lines }, []), stage: made.stage };
}

export function renameStage(def: HdWorkflowDefinition, key: string, title: string): HdWorkflowDefinition {
  return { ...def, stages: (def.stages ?? []).map((s) => (s.key === key ? { ...s, title } : s)) };
}

/** A stage past its neighbors, with its steps. */
export function moveStage(def: HdWorkflowDefinition, key: string, index: number): HdWorkflowDefinition {
  const o = read(def);
  const s = o.stages.find((x) => x.key === key);
  if (!s) return def;
  const from = o.stages.indexOf(s);
  const stages = o.stages.filter((x) => x !== s);
  stages.splice(index > from ? index - 1 : index, 0, s);
  return write({ ...o, stages });
}

export function duplicateStage(def: HdWorkflowDefinition, key: string): Done & { stage?: string } {
  const o = read(def);
  const at = o.stages.findIndex((s) => s.key === key);
  if (at < 0) return done(def);
  if (o.stages.length >= OUTLINE_MAX.stages) return no(`A workflow has up to ${OUTLINE_MAX.stages} stages.`);
  const used = keysOf(o);
  const stage = { key: fresh(used, "stage"), title: `${o.stages[at].title} (copy)`.slice(0, OUTLINE_MAX.title) };
  const { made, group } = copies(
    o.lines.filter((l) => l.stage === key && l.step.kind !== "finish"),
    used
  );
  const groups = { ...o.groups };
  for (const [from, to] of group) groups[to] = { ...o.groups[from] };
  const stages = o.stages.slice();
  stages.splice(at + 1, 0, stage);
  return { ...settle({ ...o, stages, lines: [...o.lines, ...made.map((l) => ({ ...l, stage: stage.key }))], groups }, made.map(lineKey)), stage: stage.key };
}

/** Without the heading: its steps join the stage above (the one below for the first; the last stage of all leaves a plain list). */
export function dissolveStage(def: HdWorkflowDefinition, key: string): HdWorkflowDefinition {
  const o = read(def);
  const at = o.stages.findIndex((s) => s.key === key);
  const into = (o.stages[at - 1] ?? o.stages[at + 1])?.key ?? "";
  // Read in order first, so the steps keep it.
  const lines = o.lines.map((l) => (l.stage === key ? { ...l, stage: into } : l));
  return write({ ...o, stages: o.stages.filter((s) => s.key !== key), lines });
}

/** With its steps (Finish stays). */
export function removeStage(def: HdWorkflowDefinition, key: string): HdWorkflowDefinition {
  const o = read(def);
  const stages = o.stages.filter((s) => s.key !== key);
  const lines = o.lines.filter((l) => l.stage !== key || l.step.kind === "finish").map((l) => (l.stage === key ? { ...l, stage: stages[stages.length - 1]?.key ?? "" } : l));
  return write({ ...o, stages, lines });
}

/** "New starter's start date" → "start date". */
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Stages for a workflow that has none, from when its steps are due: before
 * the form's date, on it, the first weeks after it, later. A step without a
 * due date goes with the one above it, and no step changes place. With no
 * dates to go by: up to the last approval, then the rest.
 */
export function suggestStages(def: HdWorkflowDefinition, form: HdFormField[]): HdWorkflowDefinition | null {
  const o = read(def);
  if (o.stages.length || o.lines.length < 4) return null;
  const field = dateFields(form).find((f) => o.lines.some((l) => dateOf(l.step) === f.key)) ?? null;
  let titles: string[];
  let band: number[];
  const offset = (s: LineStep): number | null => {
    const d = s.kind === "task" ? s.due : s.kind === "wait" ? s.until : undefined;
    return d && "field" in d && field && d.field === field.key ? d.offset_days ?? 0 : null;
  };
  if (field) {
    const day = lower(field.label || "the date");
    titles = [`Before the ${day}`, `On the ${day}`, "The days after", "Later"];
    const first = o.lines.map((l) => offset(l.step)).find((n) => n !== null) ?? 0;
    const bandOf = (n: number) => (n < 0 ? 0 : n === 0 ? 1 : n <= 14 ? 2 : 3);
    let now = bandOf(Math.min(first, 0) || first);
    band = o.lines.map((l) => {
      const n = offset(l.step);
      // A wait for the day itself ends what comes before it.
      if (n !== null) now = Math.max(now, l.step.kind === "wait" && n <= 0 ? 0 : bandOf(n));
      const mine = now;
      if (l.step.kind === "wait" && n !== null) now = Math.max(now, bandOf(n));
      return mine;
    });
  } else {
    const end = o.lines.map((l) => l.step.kind).lastIndexOf("approval");
    const tail = o.lines.map((l) => l.step.kind).lastIndexOf("task");
    titles = ["Approval", "The work", "Wrapping up"];
    band = o.lines.map((_, i) => (i <= end ? 0 : i <= tail ? 1 : 2));
  }
  // A group stays whole: its later steps go where its first one is.
  for (let i = 1; i < band.length; i++) if (o.lines[i].group && o.lines[i].group === o.lines[i - 1].group) band[i] = band[i - 1];
  for (let i = 1; i < band.length; i++) band[i] = Math.max(band[i], band[i - 1]);
  const bands = [...new Set(band)];
  if (bands.length < 2) return null;
  const used = keysOf(o);
  const stages = bands.map((b) => ({ key: fresh(used, "stage"), title: titles[b] }));
  return write({ ...o, stages, lines: o.lines.map((l, i) => ({ ...l, stage: stages[bands.indexOf(band[i])].key })) });
}

function dateOf(s: LineStep): string | null {
  const d = s.kind === "task" ? s.due : s.kind === "wait" ? s.until : undefined;
  return d && "field" in d ? d.field : null;
}

// --- Who and when -------------------------------------------------------------------

/** Who a line names, whatever its kind: who does it, who approves, who is told. */
export type Who =
  | { kind: "team"; team_id: number }
  | { kind: "user"; user_id: number; team_id: number | null }
  | { kind: "request_owner" }
  | { kind: "step"; step_key: string }
  | { kind: "manager" }
  | { kind: "requester" }
  | { kind: "space_owner" };

export function whoOf(s: LineStep): Who | null {
  switch (s.kind) {
    case "task":
      if (!s.assign) return { kind: "team", team_id: s.team_id };
      return s.assign.kind === "user" ? { ...s.assign, team_id: s.team_id || null } : s.assign;
    case "approval": {
      const a = s.approver as { kind: string; team_id?: number; user_id?: number };
      if (a.kind === "team") return { kind: "team", team_id: a.team_id ?? 0 };
      if (a.kind === "user") return { kind: "user", user_id: a.user_id ?? 0, team_id: null };
      return { kind: a.kind as "manager" | "space_owner" };
    }
    case "notify":
      if (s.to === "requester") return { kind: "requester" };
      return "user_id" in s.to ? { kind: "user", user_id: s.to.user_id, team_id: null } : { kind: "team", team_id: s.to.team_id };
    default:
      return null;
  }
}

/** Can a line of this kind name them? */
export function takesWho(kind: LineKind, w: Who["kind"]): boolean {
  if (w === "team" || w === "user") return kind === "task" || kind === "approval" || kind === "notify";
  if (w === "manager" || w === "space_owner") return kind === "approval";
  if (w === "requester") return kind === "notify";
  return kind === "task";
}

/** The step with somebody else on it; unchanged when its kind can't name them. `teamOf`: the team of the earlier step it follows. */
export function setWho(s: LineStep, w: Who, teamOf: (key: string) => number | null = () => null): LineStep {
  if (!takesWho(s.kind, w.kind)) return s;
  if (s.kind === "task") {
    const { assign: _was, ...rest } = s;
    if (w.kind === "team") return { ...rest, team_id: w.team_id };
    if (w.kind === "user") return { ...rest, team_id: w.team_id ?? rest.team_id, assign: { kind: "user", user_id: w.user_id } };
    if (w.kind === "step") return { ...rest, team_id: teamOf(w.step_key) || rest.team_id, assign: { kind: "step", step_key: w.step_key } };
    return { ...rest, assign: { kind: "request_owner" } };
  }
  if (s.kind === "approval") {
    const approver = w.kind === "team" ? { kind: "team", team_id: w.team_id } : w.kind === "user" ? { kind: "user", user_id: w.user_id } : { kind: w.kind };
    return { ...s, approver } as LineStep;
  }
  if (s.kind === "notify") return { ...s, to: w.kind === "team" ? { team_id: w.team_id } : w.kind === "user" ? { user_id: w.user_id } : "requester" };
  return s;
}

/** Would nobody get this step when it starts? Its team shares nothing out (1.40.0), and the step names nobody. */
export function nobodyGets(s: LineStep, teams: readonly { id: number; manual?: boolean }[]): boolean {
  return s.kind === "task" && !s.assign && !!s.team_id && !!teams.find((t) => t.id === s.team_id)?.manual;
}

/** When a line is due; a wait's is when it ends. */
export function setDue(s: LineStep, due: HdDueDef | undefined, count?: HdCountDef): LineStep {
  if (s.kind !== "task" && s.kind !== "wait") return s;
  const { count: c, count_team_id: t, ...rest } = s as LineStep & HdCountDef;
  const kept: HdCountDef = count ?? { ...(c ? { count: c } : {}), ...(t ? { count_team_id: t } : {}) };
  const tidy = due && "field" in due ? (due.offset_days ? due : { field: due.field }) : due;
  if (s.kind === "wait") return tidy ? ({ ...rest, until: tidy, ...kept } as LineStep) : s;
  const { due: _was, ...bare } = rest as HdTaskStepDefB;
  return (tidy ? { ...bare, due: tidy, ...kept } : bare) as LineStep;
}

// --- What is missing ----------------------------------------------------------------

export interface Problem {
  key: string;
  text: string;
  /** What on the line is wrong. */
  at: "title" | "who" | "due" | "settings";
  /** True when it broke because steps moved or the form changed: said at once, not only when saving. */
  broken?: boolean;
}

export interface Known {
  form: HdFormField[];
  /** The request type's form is known (it is chosen and loaded). */
  hasForm: boolean;
  teams: { id: number }[];
  people: { id: number }[] | null;
  /** The steps the saved workflow has: see isBlank. */
  saved?: ReadonlySet<string>;
}

/** Everything that would keep the workflow from being saved, line by line, in the lines' order. */
export function problems(def: HdWorkflowDefinition, k: Known): Problem[] {
  const o = read(def);
  const out: Problem[] = [];
  for (const { step: s, group } of o.lines) {
    if (isBlank(s, k.saved)) continue;
    const say = (at: Problem["at"], text: string, broken = false) => out.push({ key: s.key, at, text, ...(broken ? { broken } : {}) });
    if (!s.title?.trim()) say("title", "Give this step a name.");
    const w = whoOf(s);
    const gone = (id: number) => k.people !== null && !k.people.some((p) => p.id === id);
    if (w?.kind === "team" && !w.team_id) say("who", s.kind === "task" ? "Choose who does it." : s.kind === "approval" ? "Choose who approves." : "Choose who to tell.");
    else if (w?.kind === "team" && k.teams.length && !k.teams.some((t) => t.id === w.team_id)) say("who", "That team was deleted. Choose another.", true);
    else if (w?.kind === "user" && !w.user_id) say("who", "Choose a person.");
    else if (w?.kind === "user" && gone(w.user_id)) say("who", "That person no longer has an active account. Choose somebody else.", true);
    else if (s.kind === "task" && !s.team_id) say("settings", "Choose the team it belongs to.");
    if (w?.kind === "step" && !earlierTasks(def, s.key).some((t) => t.key === w.step_key)) {
      const from = o.lines.find((l) => l.step.key === w.step_key)?.step.title;
      say("who", from ? `“${from}” is no longer before this step, so nobody has done it yet. Choose who does this.` : "The step this one followed was removed. Choose who does it.", true);
    }
    const date = dateOf(s);
    if (date !== null && k.hasForm && !k.form.some((f) => f.key === date && f.type === "date")) say("due", date ? "The date it counts from is no longer on the form." : "Choose the date it counts from.", !!date);
    const fields = conditionFields(k.hasForm ? k.form : k.form, def, s.key);
    const rules = [...(s.when?.rules ?? []), ...((group && o.groups[group]?.when?.rules) || [])];
    for (const r of rules) {
      if (r.source === "answer" && !k.hasForm) continue;
      const bad = ruleProblem(r, fields);
      if (bad) say("settings", `Only if: ${lower(bad)}`, !!r.field && !findField(fields, r));
    }
    if (s.kind === "task") {
      if (s.route && k.hasForm) {
        if (!findField(routeFields(k.form), s.route)) say("settings", "Route to team: choose the answer to sort by.", !!s.route.field);
        else if (!s.route.map.length || s.route.map.some((m) => !m.value || !m.team_id)) say("settings", "Route to team: every row needs an answer and a team.");
      }
      if (s.outputs?.some((x) => !x.label.trim())) say("settings", "Hand-off fields: every field needs a name.");
      if (s.outputs?.some((x) => x.type === "select" && !x.options?.length)) say("settings", "Hand-off fields: a list needs its choices.");
    }
    if (s.kind === "notify" && !s.message.trim()) say("settings", "Write the message.");
  }
  for (const s of o.stages) if (!s.title.trim()) out.push({ key: s.key, at: "title", text: "Give this stage a name." });
  return out;
}

/** What a move broke, in one sentence for the notice; "" when nothing did. */
export function brokeSaid(before: HdWorkflowDefinition, after: HdWorkflowDefinition, k: Known): string {
  const had = new Set(problems(before, k).map((p) => `${p.key}:${p.text}`));
  const now = problems(after, k).filter((p) => p.broken && !had.has(`${p.key}:${p.text}`));
  if (!now.length) return "";
  const title = read(after).lines.find((l) => l.step.key === now[0].key)?.step.title ?? "A step";
  return now.length === 1 ? `“${title}” now comes before the step it reads from. See its line.` : `${now.length} steps now come before the step they read from. See their lines.`;
}
