// A pasted list becomes steps (1.42.0): one line each, from a note, an email
// or a spreadsheet. What it understands:
//
//   Before they start            a heading: it ends with ":", starts with "#",
//                                or stands over indented lines → a stage
//   - Order the laptop           bullets, numbers and tick boxes are dropped
//   + Create the accounts        "+" starts it together with the line above
//   Order the laptop <tab> IT Support <tab> 7 days before
//                                more columns (tabs, or " | "): who and when.
//                                What is neither goes to "What to do"
//
// A line that plainly says so becomes another kind of step: "HR approves…",
// "Wait until…", "Tell the requester…", "Solve the request". Everything else
// is a step somebody does. All of it goes in as one change, so one Undo takes
// it back. No React here.

import type { HdDueDef, HdFormField, HdWorkflowDefinition } from "@/lib/helpdesk/types";
import { dateFields } from "./model";
import { OUTLINE_MAX, addLines, addStage, read, setDue, setWho, write, type Done, type LineKind, type Line, type Spot, type Who } from "./outline";

export interface PasteKnown {
  form: HdFormField[];
  teams: { id: number; name: string; member_ids?: number[] }[];
  people: { id: number; name: string; username: string }[];
}

export interface PastedLine {
  title: string;
  kind: LineKind;
  who?: Who;
  due?: HdDueDef;
  notes?: string;
  /** Starts together with the line above it. */
  together?: boolean;
}

export interface Pasted {
  /** In order; the first has no title when the list starts without a heading. */
  stages: { title: string; lines: PastedLine[] }[];
  steps: number;
}

const BULLET = /^(?:[-*•◦▪–—]\s+|\(?\d{1,3}[.)]\s+|[a-z][.)]\s+|\[[ xX]?\]\s*|[☐☑✓✔]\s*)+/u;
const WORD_NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };

/** "7 days before", "-3", "the same day", "2 weeks after", "within 2 days"; null when it says no time. */
export function parseWhen(raw: string, form: HdFormField[]): HdDueDef | null {
  const s = raw.trim().toLowerCase().replace(/[−–—]/g, "-");
  if (!s) return null;
  const date = dateFields(form)[0]?.key;
  const rel = (days: number): HdDueDef | null => (!date || Math.abs(days) > 365 ? null : days ? { field: date, offset_days: days } : { field: date });
  if (/^(on )?(the )?(same |that |first )?day( of)?$|^(on )?(the )?(start|first) (date|day)$|^day (of|0|one|1)$|^0$/.test(s)) return rel(0);
  const bare = /^([+-])\s*(\d{1,3})\s*(d|days?|w|weeks?)?$/.exec(s);
  if (bare) return rel((bare[1] === "-" ? -1 : 1) * Number(bare[2]) * (bare[3]?.startsWith("w") ? 7 : 1));
  const m = /^(?:(?:within|in|after|for)\s+)?(\d{1,3}|an?|one|two|three|four|five|six|seven|ten)\s*(h|hours?|hrs?|d|days?|w|weeks?|months?)?\s*(before|after|prior|later|ahead|early)?\b(.*)$/.exec(s);
  if (!m || (m[4] && !/^( (the )?[\w' ]{0,40})$/.test(m[4]))) return null;
  const n = Number(m[1]) || WORD_NUMBER[m[1]] || 0;
  const unit = m[2] ?? (m[3] ? "d" : "");
  if (!n || !unit) return null;
  const days = unit.startsWith("w") ? n * 7 : unit.startsWith("m") ? n * 30 : n;
  const hour = unit.startsWith("h");
  if (!hour && /^(before|prior|ahead|early)$/.test(m[3] ?? "")) return rel(-days);
  // "2 days after" counts from the form's date when there is one; "within 2 days" from the step's start.
  if (!hour && /^(after|later)$/.test(m[3] ?? "") && date) return rel(days);
  if (m[3] === "before" || m[3] === "prior") return null;
  const hours = hour ? n : days * 24;
  return hours <= 8760 ? { after_hours: hours } : null;
}

/** A team, a person ("Ivy Chen", "Ivy Chen, IT Support"), or one of the words the picker has; null for anything else. */
export function parseWho(raw: string, k: PasteKnown): Who | null {
  const s = raw.trim().replace(/^@/, "").toLowerCase();
  if (!s) return null;
  const team = (n: string) => k.teams.find((t) => t.name.toLowerCase() === n || t.name.toLowerCase() === n.replace(/\s+team$/, ""));
  const t = team(s.replace(/,?\s+in turn$/, ""));
  if (t) return { kind: "team", team_id: t.id };
  if (/^(the )?(requester's |their |line )?manager$/.test(s)) return { kind: "manager" };
  if (/^(the )?(requester|asker)$/.test(s)) return { kind: "requester" };
  if (/^(the )?(request's )?owner$/.test(s)) return { kind: "request_owner" };
  const [name, ...rest] = s.split(/\s*[,(/]\s*/);
  const found = k.people.filter((p) => p.name.toLowerCase() === name || p.username.toLowerCase() === name);
  if (found.length !== 1) return null;
  const p = found[0];
  const said = team(rest.join(" ").replace(/\)$/, "").trim());
  const mine = k.teams.filter((x) => x.member_ids?.includes(p.id));
  return { kind: "user", user_id: p.id, team_id: said?.id ?? mine[0]?.id ?? null };
}

/** The kind of step a line plainly names. */
export function kindOf(title: string): LineKind {
  if (/^wait\b/i.test(title)) return "wait";
  if (/\bapprov(es?|al)\b|\bsigns? (it |this )?off\b|\bsign-off\b/i.test(title)) return "approval";
  if (/^(tell|notify|let|email)\b.*\b(requester|asker)\b/i.test(title)) return "notify";
  if (/^(solve|close|finish|complete)\b.*\b(request|ticket)\b/i.test(title)) return "finish";
  return "task";
}

const HEADER = /^(step|steps|task|tasks|what|title|name|action|who|owner|team|assignee|when|due|due date|notes?|description|details|stage)$/i;

export function parseList(text: string, k: PasteKnown): Pasted {
  const raw = text.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim() && !/^\s*\|?[\s|:-]+\|?\s*$/.test(l));
  const columns = (l: string) => {
    const t = l.trim();
    if (t.includes("\t")) return t.split("\t");
    return t.startsWith("|") ? t.replace(/^\||\|$/g, "").split("|") : t.split(/\s+\|\s+/);
  };
  const depth = (l: string) => (/^[ \t]*/.exec(l)![0].replace(/\t/g, "    ").length);
  // A spreadsheet's rows all start at the edge; its first cell may be empty, which is no indent.
  const sheet = raw.some((l) => l.trim().includes("\t"));
  const out: Pasted = { stages: [], steps: 0 };
  let here: Pasted["stages"][number] | null = null;
  raw.forEach((l, i) => {
    const cells = columns(l).map((c) => c.trim());
    if (i === 0 && cells.length > 1 && cells.every((c) => !c || HEADER.test(c))) return;
    let title = cells[0].replace(/^\*\*(.+)\*\*(:?)$/, "$1$2");
    const plus = /^[+&]\s*/.exec(title);
    if (plus) title = title.slice(plus[0].length);
    title = title.replace(BULLET, "").trim();
    const next = raw[i + 1];
    const over = !sheet && next !== undefined && depth(next) > depth(l) && depth(l) === 0 && raw.some((x, j) => j > i && depth(x) > 0);
    const heading = cells.slice(1).every((c) => !c) && (/^#{1,6}\s/.test(title) || (/:$/.test(title) && next !== undefined) || (over && !plus));
    if (heading) {
      here = { title: title.replace(/^#{1,6}\s+/, "").replace(/:$/, "").trim().slice(0, OUTLINE_MAX.title), lines: [] };
      out.stages.push(here);
      return;
    }
    if (!title) return;
    const line: PastedLine = { title: title.slice(0, OUTLINE_MAX.title), kind: kindOf(title) };
    const notes: string[] = [];
    for (const c of cells.slice(1)) {
      if (!c) continue;
      const who = line.who ? null : parseWho(c, k);
      if (who) {
        line.who = who;
        continue;
      }
      const due = line.due ? null : parseWhen(c, k.form);
      if (due) line.due = due;
      else notes.push(c);
    }
    if (notes.length) line.notes = notes.join("\n").slice(0, 4000);
    if (!here) out.stages.push((here = { title: "", lines: [] }));
    if (plus && here.lines.length && line.kind === "task" && here.lines[here.lines.length - 1].kind === "task") line.together = true;
    here.lines.push(line);
    out.steps++;
  });
  return out;
}

/** "Wait until the day before": the form's date; else a day. */
function waitUntil(title: string, form: HdFormField[]): HdDueDef {
  const t = title.toLowerCase();
  const date = dateFields(form)[0]?.key;
  if (!date || !/\b(until|till)\b/.test(t)) {
    const for_ = /\b(?:for|wait)\s+(.+)$/.exec(t);
    const due = for_ ? parseWhen(for_[1], []) : null;
    return due ?? { after_hours: 24 };
  }
  const when = parseWhen(t.replace(/^.*?\b(?:until|till)\s+/, ""), form);
  if (when && "field" in when) return when;
  return /\bday before\b/.test(t) ? { field: date, offset_days: -1 } : { field: date };
}

function fill(l: Line, p: PastedLine, k: PasteKnown): Line {
  let s = l.step;
  if (p.who) s = setWho(s, p.who);
  // A step keeps the team a person brought; a person in no team asks for one on the line.
  if (s.kind === "wait") s = setDue(s, p.due ?? waitUntil(p.title, k.form));
  else if (p.due) s = setDue(s, p.due);
  if (p.notes && s.kind === "task") s = { ...s, description: p.notes };
  return { ...l, step: s };
}

const stageAt = (lines: Line[], key: string) => lines.find((l) => l.step.key === key)?.stage ?? "";

/**
 * The list as steps at `spot`. Headings become stages: into a workflow
 * without stages as its first ones, else after the stage the spot is in.
 */
export function insertList(def: HdWorkflowDefinition, spot: Spot, pasted: Pasted, k: PasteKnown): Done & { stages?: number } {
  const headed = pasted.stages.some((s) => s.title);
  const keys: string[] = [];
  let now = def;
  let at: Spot = spot;
  let count = 0;
  for (const s of pasted.stages) {
    if (headed && s.title) {
      const o = read(now);
      const key = "stage" in at ? at.stage : stageAt(o.lines, "after" in at ? at.after : at.before);
      const i = key ? o.stages.findIndex((x) => x.key === key) + 1 : o.stages.length;
      const r = addStage(now, o.stages.length ? i : 1, s.title);
      if (!r.ok) return r;
      now = r.def;
      at = { stage: r.stage! };
      count++;
    }
    if (!s.lines.length) continue;
    // A second Finish is never added: the one there is stays last.
    const has = read(now).lines.some((l) => l.step.kind === "finish");
    const lines = s.lines.filter((l) => l.kind !== "finish" || !has);
    for (const p of lines) {
      const r = addLines(now, at, [{ kind: p.kind, title: p.title }]);
      if (!r.ok) return r;
      const o = read(r.def);
      const key = r.keys[0];
      const i = o.lines.findIndex((l) => l.step.key === key);
      o.lines[i] = fill(o.lines[i], p, k);
      if (p.together && i > 0 && o.lines[i - 1].step.kind === "task") {
        const g = o.lines[i - 1].group || `same_${key}`;
        o.lines[i - 1] = { ...o.lines[i - 1], group: g };
        o.lines[i] = { ...o.lines[i], group: g };
        o.groups[g] ??= {};
        if (o.lines.filter((l) => l.group === g).length > OUTLINE_MAX.group) return { ok: false, why: `Up to ${OUTLINE_MAX.group} steps can start at the same time.` };
      } else if (!("after" in spot) || keys.length) {
        // Only Enter's place inherits a group; a pasted line stands on its own unless it says "+".
        o.lines[i] = { ...o.lines[i], group: "" };
      }
      now = write(o);
      keys.push(key);
      if (p.kind !== "finish") at = { after: key };
    }
  }
  if (now.steps.length > OUTLINE_MAX.steps) return { ok: false, why: `A workflow has up to ${OUTLINE_MAX.steps} steps. Start a second workflow for the rest.` };
  return { ok: true, def: now, keys, stages: count };
}
