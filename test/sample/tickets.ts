// The sample company's 2,000 tickets over 18 months: who asked, what was
// said, how long it took and where it stands now.
//
// A server that starts on them finds nothing to do: a target that passed is
// marked as missed, and one still ahead is a day away or more. What hangs on a ticket
// beyond its conversation (workflows, checklists, events, assets) is in
// work.ts.

import { AGENT_IDS, COMPANY, PEOPLE, PORTAL_CUSTOMER, SIZE, TEAMS, TICKETS, TICKET_STATUSES } from "./company";
import { CUSTOMER_TARGETS, TARGETS, type Desk, type Priority, type TeamKey } from "./desk";
import type { Files, Stored } from "./files";
import { DAY, HOUR, MIN, Random, addDays, dayOf, ids, instant, iso, weekday, type Row, type Tables } from "./kit";
import type { Person } from "./people";
import { FIRST, ISSUES, LAST, LONG_SUBJECT, agentSays, handle, note, place, requesterSays, withPlace, type Issue, type Lang } from "./words";
import { addRest, addWork, merge } from "./work";

export type Status = keyof typeof TICKET_STATUSES;

export interface Ticket {
  id: number;
  team: TeamKey;
  status: Status;
  priority: Priority;
  created: number;
  first: number | null;
  solved: number | null;
  /** How long it waited for the requester or stood on hold, all told. */
  paused: number;
  firstDue: number | null;
  resolveDue: number | null;
  assignee: number | null;
  row: Row;
}

export interface Asker {
  id: number | null;
  name: string;
  email: string;
  contact: number | null;
}

/** What one ticket is to be; the rest is drawn. */
export interface Wish {
  id: number;
  status: Status;
  issue: Issue;
  created: number;
  asker: Asker;
  assignee?: number | null;
  priority?: Priority;
  /** More than this many messages from both sides. */
  messages?: number;
  row?: Row;
  /** Files with the first message. */
  files?: [string, Stored][];
}

const WAITING: readonly Status[] = ["pending", "on_hold"];
const OVER: readonly Status[] = ["solved", "closed"];

export class TicketBook {
  readonly list: Ticket[] = [];
  readonly r = new Random("tickets");
  private readonly messageId = ids();
  private readonly fileId = ids();
  constructor(readonly t: Tables, readonly files: Files, readonly now: number, readonly people: Person[], readonly desk: Desk) {
    for (const first of ["hd_portal_contacts", "hd_tickets", "hd_messages", "hd_attachments"]) t.add(first);
  }

  person = (id: number) => this.people[id - 1001];
  asker = (id: number): Asker => ({ id, name: this.person(id).name, email: this.person(id).email, contact: null });

  say(ticket: number, at: number, by: { id: number | null; name: string; email?: string }, kind: "public" | "internal" | "system", body: string, more: Row = {}): number {
    const id = this.messageId();
    this.t.add("hd_messages", { id, ticket_id: ticket, author_id: by.id, author_name: by.name, author_email: by.email ?? "", kind, body, via: kind === "system" ? "system" : "desk", created_at: iso(at), ...more });
    return id;
  }
  attach(ticket: number, message: number, at: number, by: Asker, list: [string, Stored][]): void {
    const files = list.map(([filename, f]) => {
      const id = this.fileId();
      this.t.add("hd_attachments", { id, ...f, filename, ticket_id: ticket, message_id: message, uploaded_by: by.id, portal_contact_id: by.contact, created_at: iso(at) });
      return { id, name: filename, size: f.size, type: f.mime_type };
    });
    this.t.of("hd_messages").find((m) => m.id === message)!.attachments = files;
  }

  /** The two targets: minutes of the team's office, or plain time where the team says so. */
  private targets(team: TeamKey, p: Priority, created: number, waited: number): { first: number; resolve: number; firstDue: number; resolveDue: number } {
    const v = (team === "customers" && CUSTOMER_TARGETS[p]) || { ...TARGETS[p], always: undefined };
    const clock = this.desk.hours[team];
    const due = (minutes: number) => (v.always ? created + minutes * MIN : clock.add(created, minutes));
    return { first: v.first, resolve: v.resolve, firstDue: due(v.first), resolveDue: due(v.resolve + waited) };
  }

  add(w: Wish): Ticket {
    const { r, now } = this;
    const { issue, status, created, asker } = w;
    const team = issue.team;
    const clock = this.desk.hours[team];
    const lang: Lang = issue.lang ?? "en";
    const over = OVER.includes(status);
    const waiting = WAITING.includes(status);
    const answered = status !== "new" && !(status === "open" && r.chance(0.15) && !w.messages && team !== "customers");
    const members = this.desk.members[team];
    const assignee = w.assignee !== undefined ? w.assignee : status === "new" ? (team !== "customers" && r.chance(0.3) ? r.pick(members) : null) : r.pick(members);
    const agent = assignee ? this.person(assignee) : this.person(members[0]);
    const desk = { id: agent.id, name: agent.name };

    // Nothing in the sample happened in the last hour.
    const last = Math.floor((now - HOUR) / MIN) * MIN;
    const room = clock.between(created, last);
    let first: number | null = null;
    let solved: number | null = null;
    let pausedFrom: number | null = null;
    let paused = 0;
    let waited = 0;
    let priority: Priority = w.priority ?? r.pick(["low", "normal", "normal", "normal", "normal", "high", "high", "urgent"] as const);
    let d = this.targets(team, priority, created, 0);
    let soon = { first: false, resolve: false };
    if (answered) {
      const wanted = Math.floor(d.first * (r.chance(0.83) ? 0.03 + r.next() * 0.9 : 1.1 + r.next() * 1.4));
      first = clock.add(created, Math.max(1, Math.min(wanted, Math.floor(room * (over ? 0.3 : 0.6)))));
      // Nobody was at work since (a weekend, a holiday): then someone answered from home.
      if (first > last) first = created + Math.floor((last - created) / 2 / MIN) * MIN;
    }
    if (over) {
      // Some waited for an answer in between: that time does not count against the desk.
      const wanted = Math.floor(d.resolve * (r.chance(0.8) ? 0.1 + r.next() * 0.85 : 1.05 + r.next() * 0.9));
      const after = clock.between(created, first!);
      if (r.chance(0.25)) {
        pausedFrom = first! + r.int(1, 30) * MIN;
        const until = Math.min(pausedFrom + r.int(2, 72) * HOUR, created + Math.floor((last - created) / 2 / MIN) * MIN);
        if (until > pausedFrom) {
          paused = until - pausedFrom;
          waited = clock.between(pausedFrom, until);
        }
      }
      const end = pausedFrom ? pausedFrom + paused : first!;
      solved = Math.max(end + 5 * MIN, clock.add(created, Math.max(after + 1, Math.min(wanted + waited, Math.floor(room * 0.95)))));
      if (solved > last) solved = last;
    } else if (!waiting) {
      // Still to do: what is late was late hours ago, and what is due has a day left at least, so nothing falls due during a check.
      const quiet = (due: number, done: boolean) => done || due < now - 2 * HOUR || due > now + DAY;
      for (const p of [priority, "low", "normal", "urgent", "high"] as Priority[]) {
        d = this.targets(team, p, created, 0);
        priority = p;
        soon = { first: !quiet(d.firstDue, first !== null), resolve: !quiet(d.resolveDue, false) };
        if (!soon.first && !soon.resolve) break;
      }
      // Seldom none fits (a Monday, for what came in on Friday evening): then this one has no target.
    }
    if (waited) d = this.targets(team, priority, created, waited);
    const stopped = waiting ? Math.max(first!, last - r.int(3, 30) * HOUR) : null;

    const external = asker.contact !== null;
    const merged = w.row?.merged_into != null;
    const row: Row = {
      id: w.id,
      number: w.id,
      subject: withPlace(r, issue.subject),
      requester_id: asker.id,
      requester_name: asker.name,
      requester_email: asker.email,
      portal_contact_id: asker.contact,
      team_id: TEAMS[team].id,
      assignee_id: assignee,
      status,
      priority,
      category: issue.category,
      subcategory: issue.sub,
      tags: issue.tags ?? [],
      request_type_id: issue.type ? this.desk.types.get(issue.type) : null,
      form_answers: this.answers(issue.type, created),
      source: issue.type ? (external ? "portal_external" : "portal") : external ? r.pick(["email", "email", "portal_external"]) : r.pick(["portal", "portal", "email", "desk", "doc", "handbook"]),
      sla_policy_id: 1001 + Object.keys(TARGETS).indexOf(priority),
      first_reply_due: soon.first ? null : iso(d.firstDue),
      resolve_due: soon.resolve ? null : iso(d.resolveDue),
      first_replied_at: first && iso(first),
      solved_at: solved && iso(solved),
      closed_at: status === "closed" ? iso(solved! + 5 * DAY < last ? solved! + 5 * DAY : solved!) : null,
      sla_paused_at: stopped && iso(stopped),
      sla_paused_ms: paused,
      sla_paused_business_ms: waited * MIN,
      reply_token: r.hex(16),
      created_at: iso(created),
      first_reply_breached_at: !soon.first && (first ?? now) > d.firstDue && (first || !waiting) ? iso(d.firstDue) : null,
      resolve_breached_at: !soon.resolve && (solved ?? now) > d.resolveDue && !waiting && !merged ? iso(d.resolveDue) : null,
      sla_warned_at: !over && !waiting ? iso(last) : null,
      language: lang === "en" ? null : lang,
      language_source: lang === "en" ? "" : "text",
      ...w.row,
    };
    const ticket: Ticket = { id: w.id, team, status, priority, created, first, solved, paused, firstDue: row.first_reply_due ? d.firstDue : null, resolveDue: row.resolve_due ? d.resolveDue : null, assignee: (row.assignee_id as number | null) ?? null, row };
    this.list.push(ticket);
    this.t.add("hd_tickets", row);
    row.updated_at = this.talk(w, ticket, lang, desk, stopped ?? solved ?? last);
    return ticket;
  }

  private answers(type: string | undefined, created: number): Row {
    const { r } = this;
    const on = (days: number) => addDays(dayOf(created, COMPANY.timezone), days);
    switch (type) {
      case "new-laptop": return { model: r.pick(["light", "large", "workstation"]), why: "My old one is six years old." };
      case "access": return { what: "Calibration archive", until: r.chance(0.3) ? on(90) : null };
      case "leave": return { from: on(r.int(10, 60)), days: r.int(1, 15) };
      case "badge": return { kind: r.pick(["lost", "broken", "new"]) };
      case "room-event": return { start: `${on(12)}T10:00`, end: `${on(12)}T12:00`, room: r.pick(["lowe", "panda", "hall-3"]), people: r.int(3, 12) };
      case "repair": return { serial: `PX-40-${r.int(1000, 9999)}`, fault: "Reads too high" };
      default: return {};
    }
  }

  /** The conversation from the first message to where it stands. Gives back when the last thing was said. */
  private talk(w: Wish, k: Ticket, lang: Lang, agent: { id: number; name: string }, until: number): string {
    const { r } = this;
    const { asker, issue } = w;
    const ask = { id: asker.id, name: asker.name, email: asker.email };
    const via = k.row.source === "email" ? "email" : asker.contact ? "customer_portal" : "portal";
    const opening = this.say(k.id, k.created, ask, "public", `${withPlace(r, issue.body)}${r.chance(0.2) ? `\n\n${place(r)}` : ""}`, { via, ...(via === "email" ? { email_message_id: `<sample-${k.id}@mail.example>`, sender_verified: true } : {}) });
    const files: [string, Stored][] = w.files ?? (r.chance(0.07) ? [[r.pick(["photo.png", "Foto vom Display.png", "screenshot.png"]), this.files.picture()]] : r.chance(0.02) ? [["export.zip", this.files.of("zip")]] : r.chance(0.03) ? [["Lieferschein.pdf", this.files.of("pdf")]] : []);
    if (files.length) this.attach(k.id, opening, k.created, asker, files);
    if (via === "email" && k.id % 6 === 0) this.t.add("hd_message_html", { message_id: opening, html: `<p>${issue.body.replace(/%/g, "B1.07")}</p><p><b>${asker.name}</b></p>`, size: 200 });
    if (k.assignee) this.say(k.id, k.created, { id: null, name: "Assignment" }, "internal", `Assigned to ${agent.name} by ${k.team === "facilities" ? "load balancing" : "round robin"}.`, { via: "system", event: "change" });
    if (k.first === null) return iso(k.created);

    // Who writes next, in turn, from the first reply up to the last word.
    const turns = w.messages ?? (r.chance(0.45) ? 0 : r.int(1, 5));
    const step = Math.max(MIN, Math.floor((until - k.first) / (turns + 1) / MIN) * MIN);
    this.say(k.id, k.first, agent, "public", turns || !k.solved ? agentSays(r, lang) : withPlace(r, issue.answer));
    let at = k.first;
    for (let i = 0; i < turns; i++) {
      if (k.first + step * (i + 1) > until) break;
      at = k.first + step * (i + 1);
      if (i % 2) this.say(k.id, at, agent, "public", agentSays(r, lang));
      else {
        const m = this.say(k.id, at, ask, "public", requesterSays(r, lang), { via });
        if (w.messages && i % 12 === 0) this.attach(k.id, m, at, asker, [[`reading ${i + 1}.png`, this.files.picture()]]);
      }
    }
    if (r.chance(0.2)) this.say(k.id, k.first, agent, "internal", note(r));
    if (k.solved) {
      if (turns) this.say(k.id, k.solved, agent, "public", withPlace(r, issue.answer));
      if (k.row.merged_into == null) this.say(k.id, k.solved, agent, "system", `${agent.name} changed the status from Open to Solved`);
      return iso(k.solved);
    }
    // Waiting: the desk spoke last. Open: the requester did.
    if (k.status === "open" && turns % 2 === 0 && until > at) this.say(k.id, (at = until), ask, "public", requesterSays(r, lang), { via });
    if (WAITING.includes(k.status)) this.say(k.id, until, agent, "system", `${agent.name} changed the status from Open to ${k.status === "pending" ? "Waiting on requester" : "On hold"}`);
    return iso(Math.max(at, WAITING.includes(k.status) ? until : 0));
  }
}

/** A day and a minute for a ticket to come in: seldom at the weekend, mostly while people work. */
function when(r: Random, now: number, daysAgo: number): number {
  let day = addDays(dayOf(now, COMPANY.timezone), -daysAgo);
  if ([0, 6].includes(weekday(day)) && r.chance(0.85)) day = addDays(day, -2);
  const minute = r.chance(0.85) ? r.int(7 * 60, 18 * 60) : r.int(5 * 60, 23 * 60);
  return instant(day, minute, COMPANY.timezone);
}

export function addTickets(t: Tables, files: Files, now: number, people: Person[], desk: Desk): Ticket[] {
  const book = new TicketBook(t, files, now, people, desk);
  const { r } = book;

  // Customers: they have no account, only an address.
  const firms = ["orbisfarm", "nordlicht-werke", "talleres-rivera", "kestrel-labs", "hafenbau"];
  const customers: Asker[] = [];
  for (let i = 0; i < SIZE.customers; i++) {
    const name = i ? `${FIRST[(i * 7) % FIRST.length]} ${LAST[(i * 11) % LAST.length]}` : PORTAL_CUSTOMER.name;
    customers.push({ id: null, contact: 1001 + i, name, email: i ? `${handle(name)}@${firms[i % firms.length]}.example` : PORTAL_CUSTOMER.email });
    t.add("hd_portal_contacts", { id: 1001 + i, name, email: customers[i].email, created_at: iso(now - 500 * DAY), last_seen_at: iso(now - (i + 1) * DAY), blocked: i === 39 ? 1 : 0 });
  }

  const special = addWork(book, customers);

  // Everything else, oldest first, so that a higher number is a younger ticket.
  const left = { ...TICKET_STATUSES } as Record<Status, number>;
  for (const k of special) left[k.status]--;
  const plan: { status: Status; created: number }[] = [];
  const draw = (status: Status, from: number, to: number) => {
    for (let i = 0; i < left[status]; i++) plan.push({ status, created: when(r, now, r.int(from, to)) });
  };
  draw("closed", 12, 540);
  draw("solved", 10, 150);
  draw("new", 1, 12);
  draw("open", 2, 50);
  draw("pending", 5, 60);
  draw("on_hold", 5, 90);
  plan.sort((a, b) => a.created - b.created);

  const staff = people.filter((p) => p.active && !AGENT_IDS.includes(p.id));
  const byLang = (lang: Lang) => staff.filter((p) => p.lang === lang);
  const speakers = { en: byLang("en"), de: byLang("de"), es: byLang("es") };
  const issues = ISSUES.filter((i) => i.type !== "new-laptop");
  plan.forEach(({ status, created }, i) => {
    const id = 1001 + special.length + i;
    const issue = r.pick(issues);
    const outside = issue.team === "customers" || (issue.team === "service" && r.chance(0.6));
    const asker = outside ? r.pick(customers) : book.asker(r.pick(speakers[issue.lang ?? "en"]).id);
    // Every so often one goes on and on.
    const long = status === "closed" && i % 400 === 200;
    const k = book.add({ id, status, issue, created, asker, ...(long ? { messages: r.int(60, 80) } : {}), row: i % 300 === 7 ? { subject: LONG_SUBJECT } : {} });
    if (k.solved && r.chance(0.3)) Object.assign(k.row, { csat_score: r.pick([5, 5, 5, 5, 4, 4, 4, 3, 2, 1]), csat_comment: r.chance(0.3) ? r.pick(["Quick and friendly", "Alles bestens 👍", "Took too long", "Muy amable"]) : "", csat_at: iso(Math.min(k.solved + r.int(1, 48) * HOUR, now - HOUR)) });
  });
  mergeAndBin(book, special.length);
  addAround(book);
  addRest(book, special.length);
  return book.list;
}

/** Tickets that said the same as another, and ones in the recycle bin. */
function mergeAndBin(book: TicketBook, special: number): void {
  const { now, r } = book;
  const rest = book.list.slice(special);
  // Into the one before it from the same team that was still open at the time.
  let merged = 0;
  for (const k of rest.filter((x) => x.status === "closed" && x.row.csat_score == null && x.id % 7 === 0)) {
    const into = rest.slice(Math.max(0, k.id - 1001 - special - 30), k.id - 1001 - special).reverse().find((o) => o.team === k.team && o.status === "closed" && o.row.merged_into == null && o.solved! > k.solved!);
    if (!into || merged === SIZE.merged - 3) continue;
    merge(book, k, into);
    merged++;
  }
  rest.filter((k) => k.status === "solved" && k.row.csat_score == null).filter((_, i) => i % 20 === 3).slice(0, 9).forEach((k) => Object.assign(k.row, { deleted_at: iso(now - r.int(1, 9) * DAY), deleted_by: PEOPLE.deskAdmin.id, deleted_by_name: PEOPLE.deskAdmin.name }));
}

/** Followers, copies, fields, time and what the desk's own rules noted. */
function addAround(book: TicketBook): void {
  const { t, now } = book;
  const r = new Random("around tickets");
  const cc = ids();
  const time = ids();
  const given = ids();
  const ran = ids();
  const ruled = ids();
  const fields = t.of("hd_custom_fields");
  for (const k of book.list) {
    if (k.row.merged_into != null) continue;
    const agent = k.assignee ? book.person(k.assignee) : null;
    const end = k.solved ?? now - HOUR;
    if (r.chance(0.05)) t.add("hd_ticket_ccs", { id: cc(), ticket_id: k.id, user_id: 1030 + (k.id % 60), name: book.person(1030 + (k.id % 60)).name, email: book.person(1030 + (k.id % 60)).email, added_at: iso(k.created) });
    if (r.chance(0.06)) t.add("hd_ticket_followers", { ticket_id: k.id, user_id: AGENT_IDS[k.id % AGENT_IDS.length], added_at: iso(k.created), muted: k.id % 5 ? 0 : 1 });
    if (r.chance(0.12)) {
      const f = fields[k.id % fields.length];
      const all = (f.all_teams as number | undefined) !== 0 || (f.team_ids as number[]).includes(k.row.team_id as number);
      const values: Record<string, [unknown, string]> = { cost_center: ["4010", "4010"], serial_no: [`PX-40-${k.id}`, `PX-40-${k.id}`], hours_spent: [2.5, "2.5"], visit_on: [dayOf(k.created, COMPANY.timezone), dayOf(k.created, COMPANY.timezone)], cause: ["wear", "Wear"], warranty: [true, "Yes"], helper: [1018, book.person(1018).name] };
      const [value, display] = values[f.key as string];
      if (all && agent) t.add("hd_ticket_custom_values", { ticket_id: k.id, field_id: f.id, value, display, updated_by: agent.id, updated_by_name: agent.name, updated_at: iso(end) });
    }
    if (k.solved && agent && (k.team === "service" || r.chance(0.05))) {
      t.add("hd_time_entries", { id: time(), ticket_id: k.id, user_id: agent.id, minutes: r.int(5, 180), note: r.chance(0.2) ? "Anfahrt inklusive" : "", logged_at: iso(k.solved), updated_at: iso(k.solved) });
      if (k.team === "service" && k.status === "solved") t.add("hd_ticket_solve_answers", { ticket_id: k.id, set_id: 1001, field_key: "repaired", set_name: "Repairs", label: "What was done", value: "New seal", display: "New seal", answered_by: agent.id, answered_by_name: agent.name, answered_at: iso(k.solved) });
    }
    if (agent && r.chance(0.3)) t.add("hd_assignment_log", { id: given(), ticket_id: k.id, at: iso(k.created), method: k.team === "facilities" ? "load_balanced" : "round_robin", to_user_id: agent.id, team_id: k.row.team_id, reason: k.team === "facilities" ? "by load balancing" : "by round robin" });
    if (agent && !k.solved && k.row.source !== "workflow" && k.team === "it") t.add("hd_assignment_ticket", { ticket_id: k.id, decision: { kind: "round_robin", rule_id: null, min_role: null, rule_name: "" }, updated_at: iso(k.created) });
    if (k.created > now - 25 * DAY && r.chance(0.5)) {
      t.add("hd_automation_runs", { id: ran(), automation_id: k.priority === "urgent" ? 1001 : 1007, ticket_id: k.id, acted: k.id % 3 ? 1 : 0, reason: k.id % 3 ? "" : "The conditions didn't match.", ran_at: iso(k.created + MIN) });
      if (r.chance(0.3)) t.add("hd_assignment_rule_runs", { id: ruled(), rule_id: 1007, ticket_id: k.id, ran_at: iso(k.created + MIN) });
    }
  }
  // A new agent's replies wait for a second pair of eyes.
  const reviewed = t.of("hd_messages").filter((m) => m.author_id === PEOPLE.newbie.id && m.kind === "public");
  reviewed.forEach((m, i) => {
    const k = book.list[(m.ticket_id as number) - 1001];
    if (k.status === "open" && m.created_at !== k.row.first_replied_at && !reviewed.some((x) => x.review_state === "pending")) Object.assign(m, { review_state: "pending" });
    else if (i % 4 === 0) Object.assign(m, { review_state: "approved", reviewed_by: PEOPLE.lead.id, reviewed_at: m.created_at });
  });
}
